"use client";

import {
  ChangeEvent,
  ClipboardEvent,
  DragEvent,
  KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ArrowUp, AtSign, Loader2, Paperclip, X } from "lucide-react";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { fileKind, formatBytes, useUpload, validateUpload } from "@/lib/upload";
import { FileTypeIcon } from "./CommentImages";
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

export const MAX_ATTACHMENTS = 8;

type LocalImage = { key: string; file: File; url: string };

/** What the optimistic comment shows for an attachment until the server copy arrives. */
export type LocalAttachment = { url: string; contentType: string; name: string; size: number };

/** Files from a FileList / DataTransfer (any type). */
function imageFiles(list: FileList | File[] | null | undefined): File[] {
  return Array.from(list ?? []);
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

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
  /**
   * Resolves when the server accepted the comment; rejects on failure. `previews` maps each
   * uploaded file id to a local object URL and its details, for the optimistic comment.
   */
  onSend: (
    body: string,
    attachmentIds: Id<"files">[],
    previews: Map<Id<"files">, LocalAttachment>,
  ) => Promise<unknown>;
}) {
  const [value, setValue] = useState("");
  const [images, setImages] = useState<LocalImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Object URLs this composer still owns; revoked on removal, after sending, or on unmount.
  const ownedUrls = useRef(new Set<string>());
  const upload = useUpload("comments");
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

  useEffect(() => {
    const owned = ownedUrls.current;
    return () => {
      owned.forEach((url) => URL.revokeObjectURL(url));
      owned.clear();
    };
  }, []);

  function addImages(files: File[]) {
    if (files.length === 0) return;
    const problems = files.map((f) => validateUpload(f, "comments"));
    const firstProblem = problems.find(Boolean) ?? null;
    files = files.filter((_, i) => !problems[i]);
    if (files.length === 0) {
      setError(firstProblem);
      return;
    }
    const room = MAX_ATTACHMENTS - images.length;
    if (room <= 0) {
      setError(`Up to ${MAX_ATTACHMENTS} attachments per comment.`);
      return;
    }
    const accepted = files.slice(0, room).map((file) => {
      const url = URL.createObjectURL(file);
      ownedUrls.current.add(url);
      return { key: `${url}`, file, url };
    });
    setImages((prev) => [...prev, ...accepted]);
    setError(
      files.length > room ? `Up to ${MAX_ATTACHMENTS} attachments per comment.` : firstProblem,
    );
  }

  function removeImage(key: string) {
    const img = images.find((i) => i.key === key);
    if (img) {
      URL.revokeObjectURL(img.url);
      ownedUrls.current.delete(img.url);
    }
    setImages((prev) => prev.filter((i) => i.key !== key));
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const files = imageFiles(e.clipboardData?.files);
    if (files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) addImages(files);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = uploading ? "none" : "copy";
    if (!dragging) setDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    const next = e.relatedTarget as Node | null;
    if (next && e.currentTarget.contains(next)) return;
    setDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (!uploading) addImages(imageFiles(e.dataTransfer.files));
  }

  async function send() {
    const body = value.trim();
    if ((!body && images.length === 0) || uploading) return;
    const sending = images;
    setMention(null);
    setDismissedStart(null);
    setError(null);

    let attachmentIds: Id<"files">[] = [];
    const previews = new Map<Id<"files">, LocalAttachment>();
    if (sending.length > 0) {
      setUploading(true);
      setProgress(0);
      const total = sending.reduce((n, img) => n + img.file.size, 0) || 1;
      const sent = sending.map(() => 0);
      try {
        const uploaded = await Promise.all(
          sending.map((img, i) =>
            upload(img.file, (fraction) => {
              sent[i] = fraction * img.file.size;
              setProgress(sent.reduce((a, b) => a + b, 0) / total);
            }),
          ),
        );
        attachmentIds = uploaded.map((u) => u.fileId);
        uploaded.forEach((u, i) =>
          previews.set(u.fileId, {
            url: sending[i].url,
            contentType: u.contentType,
            name: sending[i].file.name,
            size: sending[i].file.size,
          }),
        );
      } catch (err) {
        setUploading(false);
        setError(
          err instanceof Error && err.message
            ? `Couldn't upload: ${cleanError(err.message)}`
            : "Couldn't upload the attachments. Try again.",
        );
        return;
      }
      setUploading(false);
    }

    setValue("");
    setImages([]);
    textareaRef.current?.focus();
    onSend(body, attachmentIds, previews).then(
      () => {
        // The server copy has real URLs now; the local previews can go.
        for (const img of sending) {
          URL.revokeObjectURL(img.url);
          ownedUrls.current.delete(img.url);
        }
      },
      (err: unknown) => {
        // Give everything back so nothing is lost (unless they already started a new one).
        setValue((current) => (current.trim() ? current : body));
        setImages((current) => (current.length > 0 ? current : sending));
        setError(
          err instanceof Error && err.message
            ? cleanError(err.message)
            : "Couldn't post that comment.",
        );
      },
    );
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
      void send();
    }
  }

  const empty = value.trim().length === 0 && images.length === 0;

  return (
    <div
      data-comment-composer=""
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex flex-col gap-1"
    >
      <div ref={boxRef} className="flex items-end gap-2">
        <Avatar name={me.name} size="sm" className="mb-[5px] ring-0" />
        <div
          className={`flex min-w-0 flex-1 flex-col rounded-xl border bg-surface transition-[border-color,box-shadow] focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/15 ${
            dragging ? "border-accent bg-accent-soft/40 ring-2 ring-accent/20" : "border-border"
          } ${uploading ? "opacity-70" : ""}`}
        >
          {images.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-2 pt-2">
              {images.map((img) => (
                <div
                  key={img.key}
                  className={`group/chip relative h-14 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-hover ${
                    fileKind(img.file.type) === "image" ? "w-14" : "w-[168px] max-w-full"
                  }`}
                >
                  {fileKind(img.file.type) === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={img.url} alt={img.file.name} className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center gap-2 px-2.5" title={img.file.name}>
                      <FileTypeIcon contentType={img.file.type} size={18} />
                      <div className="min-w-0 pr-4">
                        <div className="truncate text-[12px] font-medium text-foreground">
                          {img.file.name || "File"}
                        </div>
                        <div className="font-mono text-[10.5px] text-muted">{formatBytes(img.file.size)}</div>
                      </div>
                    </div>
                  )}
                  {!uploading && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => removeImage(img.key)}
                      aria-label={`Remove ${img.file.name}`}
                      title="Remove"
                      className="absolute right-0.5 top-0.5 inline-flex size-5 items-center justify-center rounded-full bg-black/60 text-white transition-opacity hover:bg-black/80 sm:opacity-0 sm:group-hover/chip:opacity-100 sm:focus-visible:opacity-100"
                    >
                      <X size={11} strokeWidth={2.5} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="flex min-w-0 items-end">
            <textarea
              ref={textareaRef}
              value={value}
              rows={1}
              readOnly={uploading}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              onSelect={syncFromElement}
              onClick={syncFromElement}
              onFocus={syncFromElement}
              onBlur={() => setMention(null)}
              placeholder={dragging ? "Let go to attach" : "Say something, @ someone…"}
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
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  addImages(imageFiles(e.target.files));
                  e.target.value = "";
                  textareaRef.current?.focus();
                }}
              />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || images.length >= MAX_ATTACHMENTS}
                aria-label="Attach files"
                title="Attach images or files"
                className="inline-flex size-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              >
                <Paperclip size={14} />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={insertAt}
                disabled={uploading}
                aria-label="Mention someone"
                title="Mention someone"
                className="inline-flex size-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
              >
                <AtSign size={14} />
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void send()}
                disabled={empty || uploading}
                aria-label={uploading ? "Uploading" : "Send comment"}
                title={uploading ? "Uploading…" : "Send (Enter)"}
                className="inline-flex size-7 items-center justify-center rounded-lg bg-accent text-accent-foreground transition-colors hover:bg-accent-hover disabled:cursor-default disabled:bg-surface-hover disabled:text-muted"
              >
                {uploading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <ArrowUp size={14} strokeWidth={2.25} />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
      {uploading && (
        <p className="pl-8 text-[12px] text-muted" aria-live="polite">
          Uploading {images.length === 1 ? "1 attachment" : `${images.length} attachments`}…{" "}
          <span className="tabular-nums">{Math.round(progress * 100)}%</span>
        </p>
      )}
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
