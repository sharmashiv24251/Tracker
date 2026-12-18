"use client";

import { RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { Bell, Bookmark, CheckCheck, ListTodo } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { firstName, useIdentity } from "@/lib/identity";
import { useNav } from "@/lib/nav";
import { Avatar } from "@/components/ui/Avatar";
import { RichText } from "@/components/comments/RichText";
import { relativeTime, useNow } from "@/components/comments/time";

type Notification = FunctionReturnType<typeof api.notifications.list>[number];

const PANEL_WIDTH = 360;
const TITLE_PREFIX = /^\(\d+\+?\) /;

/** Bell with an unread badge; opens the current person's notification feed. */
export function NotificationBell() {
  const { me } = useIdentity();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const meId = me?._id ?? null;

  const unread = useQuery(api.notifications.unreadCount, meId ? { recipientId: meId } : "skip");
  const count = unread ?? 0;

  // Mirror the unread count in the tab title: "(3) goodweird hq".
  useEffect(() => {
    if (!count) return;
    const base = document.title.replace(TITLE_PREFIX, "");
    document.title = `(${count >= 99 ? "99+" : count}) ${base}`;
    return () => {
      document.title = document.title.replace(TITLE_PREFIX, "");
    };
  }, [count]);

  const close = useCallback(() => setOpen(false), []);

  const button = (
    <button
      ref={triggerRef}
      type="button"
      disabled={!meId}
      onClick={() => setOpen((v) => !v)}
      aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      aria-haspopup="dialog"
      aria-expanded={open}
      title="Notifications"
      className={`relative inline-flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors disabled:pointer-events-none disabled:opacity-60 ${
        open
          ? "bg-surface-hover text-foreground"
          : "text-muted-strong hover:bg-surface-hover hover:text-foreground"
      }`}
    >
      {/* Keeps ringing while anything is unread; opening the feed pauses it. */}
      <Bell
        size={21}
        strokeWidth={2.1}
        className={count > 0 && !open ? "bell-ringing text-foreground" : undefined}
      />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold leading-none tabular-nums text-accent-foreground ring-2 ring-background">
          {count > 9 ? "9+" : count}
        </span>
      )}
    </button>
  );

  return (
    <>
      {button}
      {open && meId && (
        <Panel anchorRef={triggerRef} onClose={close} recipientId={meId} unread={count} />
      )}
    </>
  );
}

function Panel({
  anchorRef,
  onClose,
  recipientId,
  unread,
}: {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  recipientId: Id<"people">;
  unread: number;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const notifications = useQuery(api.notifications.list, { recipientId });
  const { go } = useNav();
  const now = useNow();

  const markRead = useMutation(api.notifications.markRead).withOptimisticUpdate((store, args) => {
    const list = store.getQuery(api.notifications.list, { recipientId });
    const target = list?.find((n) => n._id === args.id);
    if (!list || !target || target.read) return;
    store.setQuery(
      api.notifications.list,
      { recipientId },
      list.map((n) => (n._id === args.id ? { ...n, read: true } : n)),
    );
    const count = store.getQuery(api.notifications.unreadCount, { recipientId });
    if (count !== undefined) {
      store.setQuery(api.notifications.unreadCount, { recipientId }, Math.max(0, count - 1));
    }
  });

  const markAllRead = useMutation(api.notifications.markAllRead).withOptimisticUpdate(
    (store) => {
      const list = store.getQuery(api.notifications.list, { recipientId });
      if (list) {
        store.setQuery(
          api.notifications.list,
          { recipientId },
          list.map((n) => (n.read ? n : { ...n, read: true })),
        );
      }
      store.setQuery(api.notifications.unreadCount, { recipientId }, 0);
    },
  );

  useLayoutEffect(() => {
    const place = () => {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const vw = window.innerWidth;
      const width = Math.min(PANEL_WIDTH, vw - 16);
      const left = Math.max(8, Math.min(rect.right - width, vw - width - 8));
      setPos({ top: rect.bottom + 6, left, width });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchorRef]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [onClose, anchorRef]);

  function openNotification(n: Notification) {
    if (!n.target) return;
    if (!n.read) void markRead({ id: n._id });
    onClose();
    if (n.target.kind === "reference") {
      go({ space: "content", contentTab: "references", referenceId: n.target.id });
    } else if (n.target.space === "content") {
      go({ space: "content", contentTab: "todo", taskId: n.target.id });
    } else {
      go({ space: n.target.space, taskId: n.target.id });
    }
  }

  if (!pos || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Notifications"
      style={{ top: pos.top, left: pos.left, width: pos.width }}
      className="animate-fade-up card-shadow-lg fixed z-[100] flex max-h-[70vh] flex-col overflow-hidden rounded-xl border border-border bg-surface-raised"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-2.5">
        <h2 className="font-heading text-[13.5px] font-semibold text-foreground">Notifications</h2>
        {unread > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead({ recipientId })}
            className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <CheckCheck size={13} />
            Mark all read
          </button>
        )}
      </div>

      <div className="column-scroll min-h-0 flex-1 overflow-y-auto p-1">
        {notifications === undefined ? (
          <div className="flex flex-col gap-1 p-1" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex gap-2.5 px-2 py-2">
                <div className="size-6 shrink-0 animate-pulse rounded-full bg-surface-hover" />
                <div className="flex flex-1 flex-col gap-1.5 pt-1">
                  <div className="h-2.5 w-2/3 animate-pulse rounded bg-surface-hover" />
                  <div className="h-2.5 w-1/2 animate-pulse rounded bg-surface-hover" />
                </div>
              </div>
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <div className="flex size-9 items-center justify-center rounded-full bg-surface-hover text-muted">
              <Bell size={16} />
            </div>
            <p className="text-[13px] text-muted">Nothing new. Suspiciously quiet.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-px">
            {notifications.map((n) => (
              <li key={n._id}>
                <Row n={n} now={now} onOpen={() => openNotification(n)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Row({ n, now, onOpen }: { n: Notification; now: number; onOpen: () => void }) {
  const { people, me } = useIdentity();
  const actor = n.actor ? firstName(n.actor.name) : "Someone";
  const verb = n.kind === "mention" ? "mentioned you in" : "commented on";
  const target = n.target;
  const title = target
    ? target.title.trim() || (target.kind === "reference" ? "a reference" : "a task")
    : "something that was deleted";
  const Icon = target?.kind === "reference" ? Bookmark : ListTodo;
  const label = !target
    ? "Deleted"
    : target.kind === "reference"
      ? "Reference"
      : target.space === "content"
        ? "Content to-do"
        : "Software task";
  const unread = !n.read;

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={!target}
      className={`relative flex w-full gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors disabled:cursor-default ${
        unread ? "bg-accent-soft/50 hover:bg-accent-soft" : "hover:bg-surface-hover"
      } ${!target ? "opacity-60 hover:bg-transparent" : ""}`}
    >
      {n.actor ? (
        <Avatar name={n.actor.name} size="sm" className="mt-px ring-0" />
      ) : (
        <div className="mt-px size-6 shrink-0 rounded-full bg-surface-hover" />
      )}
      <div className="min-w-0 flex-1 pr-3">
        <p className="text-[13px] leading-[1.45] text-muted-strong">
          <span className="font-semibold text-foreground">{actor}</span> {verb}{" "}
          <span className={`font-medium ${target ? "text-foreground" : "italic"}`}>{title}</span>
        </p>
        {n.excerpt && (
          <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-[1.45] text-muted [overflow-wrap:anywhere]">
            <RichText body={n.excerpt} people={people} meId={me?._id} linkify={false} />
          </p>
        )}
        <div className="mt-1 flex items-center gap-1 text-[11.5px] text-muted">
          <Icon size={11} className="shrink-0" />
          <span>{label}</span>
          <span aria-hidden>·</span>
          <span className="font-mono text-[11px]">{relativeTime(n._creationTime, now)}</span>
        </div>
      </div>
      {unread && (
        <span
          aria-label="Unread"
          className="absolute right-2.5 top-3 size-2 rounded-full bg-accent"
        />
      )}
    </button>
  );
}
