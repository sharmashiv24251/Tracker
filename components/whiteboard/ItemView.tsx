"use client";

import { memo, useLayoutEffect, useRef } from "react";
import { ImageIcon } from "lucide-react";
import {
  DEFAULT_STICKY_COLOR,
  DEFAULT_STROKE_COLOR,
  STICKY_COLORS,
  STROKE_COLORS,
  StickyColor,
  StrokeColor,
} from "@/lib/whiteboard";
import { initialsOf, stickyFontSize, strokePath } from "./geometry";
import { BoardItem, DEFAULT_TEXT_SIZE, MAX_TEXT_LENGTH } from "./types";

type Props = {
  item: BoardItem;
  editing: boolean;
  onTextChange: (ckey: string, text: string) => void;
  onEditEnd: (ckey: string) => void;
  onMeasure: (ckey: string, height: number) => void;
};

export function stickyColors(color: string | undefined) {
  return STICKY_COLORS[(color as StickyColor) ?? DEFAULT_STICKY_COLOR] ?? STICKY_COLORS.yellow;
}

export function strokeColor(color: string | undefined) {
  return STROKE_COLORS[(color as StrokeColor) ?? DEFAULT_STROKE_COLOR] ?? STROKE_COLORS.ink;
}

/** One whiteboard item, positioned in board coordinates inside the scaled sheet. */
export const ItemView = memo(function ItemView({
  item,
  editing,
  onTextChange,
  onEditEnd,
  onMeasure,
}: Props) {
  switch (item.kind) {
    case "sticky":
      return (
        <StickyItem item={item} editing={editing} onTextChange={onTextChange} onEditEnd={onEditEnd} />
      );
    case "text":
      return (
        <TextItem
          item={item}
          editing={editing}
          onTextChange={onTextChange}
          onEditEnd={onEditEnd}
          onMeasure={onMeasure}
        />
      );
    case "image":
      return <ImageItem item={item} />;
    case "stroke":
      return <StrokeItem item={item} />;
  }
});

function EditArea({
  ckey,
  value,
  fontSize,
  center,
  placeholder,
  maxHeight,
  onTextChange,
  onEditEnd,
}: {
  ckey: string;
  value: string;
  fontSize: number;
  center: boolean;
  placeholder: string;
  maxHeight?: number;
  onTextChange: (ckey: string, text: string) => void;
  onEditEnd: (ckey: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Focus once on mount (synchronously, so a mobile keyboard can open inside the tap),
  // caret at the end, without scrolling any ancestor.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const len = el.value.length;
    el.setSelectionRange(len, len);
  }, []);

  // Grow with the content.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    const h = el.scrollHeight;
    el.style.height = `${maxHeight ? Math.min(h, maxHeight) : h}px`;
  }, [value, fontSize, maxHeight]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      maxLength={MAX_TEXT_LENGTH}
      spellCheck={false}
      placeholder={placeholder}
      onChange={(e) => onTextChange(ckey, e.target.value)}
      onBlur={() => onEditEnd(ckey)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={`block w-full cursor-text resize-none overflow-hidden border-0 bg-transparent p-0 outline-none select-text placeholder:opacity-40 ${
        center ? "text-center" : "text-left"
      }`}
      style={{
        fontSize,
        lineHeight: 1.3,
        color: "inherit",
        fontFamily: "inherit",
        fontWeight: "inherit",
        letterSpacing: "inherit",
        overflowY: maxHeight ? "auto" : "hidden",
      }}
    />
  );
}

function StickyItem({
  item,
  editing,
  onTextChange,
  onEditEnd,
}: {
  item: BoardItem;
  editing: boolean;
  onTextChange: (ckey: string, text: string) => void;
  onEditEnd: (ckey: string) => void;
}) {
  const colors = stickyColors(item.color);
  const text = item.text ?? "";
  const fontSize = stickyFontSize(text, item.w, item.h);
  const initials = initialsOf(item.authorName);
  const padX = 14;
  const padTop = 14;
  const padBottom = 22;

  return (
    <div
      data-item-key={item.ckey}
      className="absolute font-heading font-medium"
      style={{
        left: item.x,
        top: item.y,
        width: item.w,
        height: item.h,
        background: colors.bg,
        color: colors.text,
        borderRadius: 2,
        boxShadow:
          "0 1px 1px rgba(15, 15, 20, 0.08), 0 4px 10px -2px rgba(15, 15, 20, 0.16), 0 14px 24px -14px rgba(15, 15, 20, 0.3)",
      }}
    >
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{ padding: `${padTop}px ${padX}px ${padBottom}px` }}
      >
        {editing ? (
          <EditArea
            ckey={item.ckey}
            value={text}
            fontSize={fontSize}
            center
            placeholder="Write something…"
            maxHeight={item.h - padTop - padBottom}
            onTextChange={onTextChange}
            onEditEnd={onEditEnd}
          />
        ) : (
          <div
            className="max-h-full w-full overflow-hidden text-center break-words whitespace-pre-wrap"
            style={{ fontSize, lineHeight: 1.3 }}
          >
            {text}
          </div>
        )}
      </div>
      {initials && (
        <span
          className="pointer-events-none absolute right-2 bottom-1.5 text-[10px] font-semibold tracking-wide"
          style={{ opacity: 0.5 }}
        >
          {initials}
        </span>
      )}
    </div>
  );
}

function TextItem({
  item,
  editing,
  onTextChange,
  onEditEnd,
  onMeasure,
}: {
  item: BoardItem;
  editing: boolean;
  onTextChange: (ckey: string, text: string) => void;
  onEditEnd: (ckey: string) => void;
  onMeasure: (ckey: string, height: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const fontSize = item.fontSize ?? DEFAULT_TEXT_SIZE;
  const text = item.text ?? "";
  const { ckey } = item;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    onMeasure(ckey, el.offsetHeight);
    const ro = new ResizeObserver(() => onMeasure(ckey, el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ckey, onMeasure]);

  return (
    <div
      ref={ref}
      data-item-key={item.ckey}
      className="absolute font-heading font-semibold text-foreground"
      style={{ left: item.x, top: item.y, width: item.w, minHeight: fontSize * 1.3 }}
    >
      {editing ? (
        <EditArea
          ckey={item.ckey}
          value={text}
          fontSize={fontSize}
          center={false}
          placeholder="Type something"
          onTextChange={onTextChange}
          onEditEnd={onEditEnd}
        />
      ) : (
        <div
          className="break-words whitespace-pre-wrap"
          style={{ fontSize, lineHeight: 1.3, letterSpacing: "-0.01em" }}
        >
          {text || <span className="text-muted">Text</span>}
        </div>
      )}
    </div>
  );
}

function ImageItem({ item }: { item: BoardItem }) {
  return (
    <div
      data-item-key={item.ckey}
      className="absolute overflow-hidden bg-surface-hover"
      style={{
        left: item.x,
        top: item.y,
        width: item.w,
        height: item.h,
        borderRadius: 4,
        boxShadow: "0 1px 2px rgba(15, 15, 20, 0.1), 0 8px 20px -10px rgba(15, 15, 20, 0.35)",
      }}
    >
      {item.previewUrl || item.url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.previewUrl ?? item.url ?? undefined}
          alt=""
          draggable={false}
          className="pointer-events-none block h-full w-full object-cover select-none"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-muted">
          <ImageIcon size={Math.max(16, Math.min(item.w, item.h) / 6)} strokeWidth={1.5} />
        </div>
      )}
    </div>
  );
}

function StrokeItem({ item }: { item: BoardItem }) {
  const d = strokePath(item.points ?? [], item.w, item.h);
  const width = item.strokeWidth ?? 4;
  return (
    <div
      data-item-key={item.ckey}
      className="pointer-events-none absolute"
      style={{ left: item.x, top: item.y, width: item.w, height: item.h }}
    >
      <svg width={item.w} height={item.h} className="block overflow-visible">
        <path
          d={d}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ stroke: strokeColor(item.color), strokeWidth: width }}
        />
        {/* Wider invisible hit area so thin strokes are easy to grab. */}
        <path
          d={d}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            stroke: "transparent",
            strokeWidth: Math.max(width + 12, 16),
            pointerEvents: "stroke",
          }}
        />
      </svg>
    </div>
  );
}
