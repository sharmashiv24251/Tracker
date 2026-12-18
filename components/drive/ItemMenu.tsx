"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, ExternalLink, FolderInput, FolderOpen, Pencil, Trash2 } from "lucide-react";

export type MenuAction = "open" | "download" | "rename" | "move" | "delete";

export type MenuState = { key: string; x: number; y: number; isFolder: boolean };

/**
 * Per-item menu, opened from the ⋯ button or a right-click, at a point on screen. Closes on
 * outside click, Escape, scroll and resize.
 */
export function ItemMenu({
  menu,
  onAction,
  onClose,
}: {
  menu: MenuState;
  onAction: (action: MenuAction) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Keep the panel on screen (flip up / left near the edges).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8));
    const top = menu.y + height + 8 > window.innerHeight ? Math.max(8, menu.y - height) : menu.y;
    setPos({ left, top });
  }, [menu]);

  // Focus the first entry once, so the menu works from the keyboard.
  useEffect(() => {
    ref.current?.querySelector("button")?.focus();
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const onDismiss = () => onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("blur", onDismiss);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onDismiss, true);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("blur", onDismiss);
    };
  }, [onClose]);

  const entries: { action: MenuAction; label: string; Icon: typeof Pencil; hint?: string }[] = [
    {
      action: "open",
      label: "Open",
      Icon: menu.isFolder ? FolderOpen : ExternalLink,
      hint: "Enter",
    },
    ...(menu.isFolder
      ? []
      : [{ action: "download" as const, label: "Download", Icon: Download }]),
    { action: "rename", label: "Rename", Icon: Pencil, hint: "F2" },
    { action: "move", label: "Move to…", Icon: FolderInput },
  ];

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = Array.from(ref.current?.querySelectorAll("button") ?? []);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? "visible" : "hidden" }}
      className="animate-fade-up card-shadow-lg fixed z-[100] min-w-[188px] rounded-xl border border-border bg-surface-raised p-1"
    >
      {entries.map(({ action, label, Icon, hint }) => (
        <button
          key={action}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onAction(action);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
        >
          <Icon size={14} className="text-muted-strong" />
          <span className="flex-1">{label}</span>
          {hint && <span className="font-mono text-[11px] text-muted">{hint}</span>}
        </button>
      ))}
      <div className="my-1 h-px bg-border" />
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          onAction("delete");
        }}
        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-danger transition-colors hover:bg-danger-soft focus-visible:bg-danger-soft focus-visible:outline-none"
      >
        <Trash2 size={14} />
        <span className="flex-1">Delete</span>
      </button>
    </div>,
    document.body,
  );
}
