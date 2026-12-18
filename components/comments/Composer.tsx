"use client";

import {
  ChangeEvent,
  KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ArrowUp, AtSign } from "lucide-react";
import { Doc } from "@/convex/_generated/dataModel";
import { firstName } from "@/lib/identity";
import { mentionHandle } from "@/lib/mentions";
import { Avatar } from "@/components/ui/Avatar";

const LINE_HEIGHT = 20;
const PADDING_Y = 7;
const MAX_ROWS = 6;
const MAX_HEIGHT = LINE_HEIGHT * MAX_ROWS + PADDING_Y * 2;
const MAX_SUGGESTIONS = 6;
const LIST_WIDTH = 232;
const ROW_HEIGHT = 34;

const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** The `@word` token the caret is in (or right after), if any. */
function mentionAt(value: string, caret: number): { start: number; end: number; query: string } | null {
  let i = caret;
  while (i > 0 && WORD_CHAR.test(value[i - 1]) && caret - i <= 32) i--;
  if (i === 0 || value[i - 1] !== "@") return null;
  const at = i - 1;
  // Same rule as lib/mentions: "@" must follow start / whitespace / punctuation (not emails).
  const before = at > 0 ? value[at - 1] : "";
  if (before && (WORD_CHAR.test(before) || before === "@")) return null;
  let end = caret;
  while (end < value.length && WORD_CHAR.test(value[end])) end++;
  return { start: at, end, query: value.slice(at + 1, caret) };
}

type Anchor = { top: number; bottom: number; left: number; vw: number; vh: number };

function anchorOf(el: HTMLElement | null): Anchor | null {
  const rect = el?.getBoundingClientRect();
  if (!rect) return null;
  return {
    top: rect.top,
    bottom: rect.bottom,
    left: rect.left,
    vw: window.innerWidth,
    vh: window.innerHeight,
  };
}

type MentionState = {
  start: number;
  end: number;
  query: string;
  active: number;
  anchor: Anchor;
};

function matches(person: Doc<"people">, query: string): number {
  if (!query) return 1;
  const q = query.toLowerCase();
  const name = person.name.trim().toLowerCase();
  if (name.startsWith(q)) return 3;
  if (name.replace(/\s+/g, "").startsWith(q)) return 2;
  if (name.split(/\s+/).some((w) => w.startsWith(q))) return 1;
  return 0;
}

export function Composer({
  me,
  people,
  onSend,
}: {
  me: Doc<"people">;
  people: Doc<"people">[];
  /** Resolves when the server accepted the comment; rejects on failure. */
  onSend: (body: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState("");
  const [mention, setMention] = useState<MentionState | null>(null);
  const [dismissedStart, setDismissedStart] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const listId = useId();

  const suggestions = useMemo(() => {
    if (!mention) return [];
    return people
      .filter((p) => p._id !== me._id)
      .map((p) => ({ person: p, score: matches(p, mention.query) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name))
      .slice(0, MAX_SUGGESTIONS)
      .map((s) => s.person);
  }, [people, me._id, mention]);

  const listOpen = mention !== null && mention.start !== dismissedStart && suggestions.length > 0;
  const active = mention ? Math.min(mention.active, Math.max(0, suggestions.length - 1)) : 0;

  // Auto-grow (1–6 rows) and restore the caret after programmatic edits.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const height = Math.min(el.scrollHeight, MAX_HEIGHT);
    el.style.height = `${height}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? "auto" : "hidden";
    if (pendingCaret.current !== null) {
      const caret = pendingCaret.current;
      pendingCaret.current = null;
      el.setSelectionRange(caret, caret);
    }
  }, [value]);

  // Keep the suggestion list glued to the composer while things scroll or resize.
  useEffect(() => {
    if (!listOpen) return;
    const update = () => {
      const anchor = anchorOf(boxRef.current);
      if (anchor) setMention((prev) => (prev ? { ...prev, anchor } : prev));
    };
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [listOpen]);

  /** Recomputes the @token under the caret for a given text + caret position. */
  function syncMention(text: string, caret: number | null) {
    const token = caret === null ? null : mentionAt(text, caret);
    const anchor = token ? anchorOf(boxRef.current) : null;
    if (!token || !anchor) {
      setMention(null);
      setDismissedStart(null);
      return;
    }
    setMention((prev) => ({
      ...token,
      anchor,
      active: prev && prev.start === token.start && prev.query === token.query ? prev.active : 0,
    }));
    setDismissedStart((d) => (d === token.start ? d : null));
  }

  function syncFromElement() {
    const el = textareaRef.current;
    if (!el) return;
    syncMention(el.value, el.selectionStart === el.selectionEnd ? el.selectionStart : null);
  }

  function handleChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const el = e.target;
    setValue(el.value);
    if (error) setError(null);
    syncMention(el.value, el.selectionStart === el.selectionEnd ? el.selectionStart : null);
  }

  function insertMention(person: Doc<"people">) {
    if (!mention) return;
    const handle = mentionHandle(person, people);
    const after = value.slice(mention.end);
    const spacer = /^\s/.test(after) ? "" : " ";
    const next = value.slice(0, mention.start) + handle + spacer + after;
    const caret = mention.start + handle.length + 1;
    pendingCaret.current = caret;
    setValue(next);
    setMention(null);
    setDismissedStart(null);
  }

  function insertAt() {
    const el = textareaRef.current;
    if (!el) return;
    const focused = document.activeElement === el;
    const start = focused ? el.selectionStart : value.length;
    const end = focused ? el.selectionEnd : value.length;
    const prev = value.slice(0, start);
    const lead = prev && !/\s$/.test(prev) ? " " : "";
    const next = prev + lead + "@" + value.slice(end);
    const caret = start + lead.length + 1;
    pendingCaret.current = caret;
    if (!focused) el.focus();
    setValue(next);
    syncMention(next, caret);
  }

  function send() {
    const body = value.trim();
    if (!body) return;
    setValue("");
    setMention(null);
    setDismissedStart(null);
    setError(null);
    textareaRef.current?.focus();
    onSend(body).catch((err: unknown) => {
      // Give the text back so nothing is lost (unless they already started a new one).
      setValue((current) => (current.trim() ? current : body));
      setError(err instanceof Error && err.message ? cleanError(err.message) : "Couldn't post that comment.");
    });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;

    if (listOpen && mention) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const n = suggestions.length;
        setMention({ ...mention, active: (active + delta + n) % n });
        return;
      }
      if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
        e.preventDefault();
        const person = suggestions[active];
        if (person) insertMention(person);
        return;
      }
      if (e.key === "Escape") {
        // Close just the list; the surrounding modal / panel must not see this Escape.
        e.preventDefault();
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        setDismissedStart(mention.start);
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  const empty = value.trim().length === 0;

  return (
    <div className="flex flex-col gap-1">
      <div ref={boxRef} className="flex items-end gap-2">
        <Avatar name={me.name} size="sm" className="mb-[5px] ring-0" />
        <div className="flex min-w-0 flex-1 items-end rounded-xl border border-border bg-surface transition-[border-color,box-shadow] focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/15">
          <textarea
            ref={textareaRef}
            value={value}
            rows={1}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onSelect={syncFromElement}
            onClick={syncFromElement}
            onFocus={syncFromElement}
            onBlur={() => setMention(null)}
            placeholder="Comment, @mention someone…"
            aria-label="Write a comment"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={listOpen}
            aria-controls={listOpen ? listId : undefined}
            aria-activedescendant={listOpen ? `${listId}-${active}` : undefined}
            className="block min-w-0 flex-1 resize-none bg-transparent px-3 text-[13px] text-foreground outline-none placeholder:text-muted"
            style={{ lineHeight: `${LINE_HEIGHT}px`, paddingTop: PADDING_Y, paddingBottom: PADDING_Y }}
          />
          <div className="flex shrink-0 items-center gap-0.5 p-[3px]">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={insertAt}
              aria-label="Mention someone"
              title="Mention someone"
              className="inline-flex size-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              <AtSign size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={send}
              disabled={empty}
              aria-label="Send comment"
              title="Send (Enter)"
              className="inline-flex size-7 items-center justify-center rounded-lg bg-accent text-accent-foreground transition-colors hover:bg-accent-hover disabled:cursor-default disabled:bg-surface-hover disabled:text-muted"
            >
              <ArrowUp size={14} strokeWidth={2.25} />
            </button>
          </div>
        </div>
      </div>
      {error && <p className="pl-8 text-[12px] text-danger">{error}</p>}

      {listOpen &&
        mention &&
        typeof document !== "undefined" &&
        createPortal(
          <SuggestionList
            id={listId}
            anchor={mention.anchor}
            people={people}
            suggestions={suggestions}
            active={active}
            onHover={(i) => setMention((prev) => (prev ? { ...prev, active: i } : prev))}
            onPick={insertMention}
          />,
          document.body,
        )}
    </div>
  );
}

function cleanError(message: string): string {
  // Convex wraps server errors ("[CONVEX M(...)] ... Uncaught Error: X at ..."); keep just X.
  const m = message.match(/Uncaught Error:\s*([^\n]+?)(?:\s+at\s|\n|$)/);
  return m?.[1] ?? "Couldn't post that comment.";
}

function SuggestionList({
  id,
  anchor,
  people,
  suggestions,
  active,
  onHover,
  onPick,
}: {
  id: string;
  anchor: Anchor;
  people: Doc<"people">[];
  suggestions: Doc<"people">[];
  active: number;
  onHover: (index: number) => void;
  onPick: (person: Doc<"people">) => void;
}) {
  const width = Math.min(LIST_WIDTH, anchor.vw - 16);
  const left = Math.max(8, Math.min(anchor.left, anchor.vw - width - 8));
  const estimated = suggestions.length * ROW_HEIGHT + 8;
  // Prefer opening above the composer (it usually sits at the bottom of its container).
  const above = anchor.top - estimated - 6 >= 8 || anchor.top > anchor.vh - anchor.bottom;
  const style = above
    ? { left, width, bottom: anchor.vh - anchor.top + 6 }
    : { left, width, top: anchor.bottom + 6 };

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Mention someone"
      style={style}
      // Keep focus (and the caret) in the textarea while picking.
      onMouseDown={(e) => e.preventDefault()}
      className="animate-fade-up card-shadow-lg fixed z-[300] max-h-[240px] overflow-y-auto rounded-xl border border-border bg-surface-raised p-1"
    >
      {suggestions.map((person, i) => (
        <button
          key={person._id}
          id={`${id}-${i}`}
          type="button"
          role="option"
          aria-selected={i === active}
          tabIndex={-1}
          onMouseMove={() => i !== active && onHover(i)}
          onClick={() => onPick(person)}
          className={`flex h-[34px] w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors ${
            i === active ? "bg-surface-hover text-foreground" : "text-muted-strong"
          }`}
        >
          <Avatar name={person.name} size="xs" className="ring-0" />
          <span className="min-w-0 flex-1 truncate font-medium">{firstName(person.name)}</span>
          <span className="shrink-0 truncate text-[12px] text-muted">
            {mentionHandle(person, people)}
          </span>
        </button>
      ))}
    </div>
  );
}
