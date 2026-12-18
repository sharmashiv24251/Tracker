"use client";

import { ReactNode } from "react";
import {
  ArrowUpToLine,
  Hand,
  ImagePlus,
  Maximize,
  Minus,
  MousePointer2,
  PenLine,
  Plus,
  StickyNote,
  Trash2,
  Type,
} from "lucide-react";
import {
  MAX_ITEMS,
  STICKY_COLORS,
  STICKY_COLOR_KEYS,
  STROKE_COLORS,
  STROKE_COLOR_KEYS,
  STROKE_WIDTHS,
  StickyColor,
  StrokeColor,
} from "@/lib/whiteboard";
import { HoldButton } from "@/components/ui/HoldButton";
import { BoardItem, DEFAULT_TEXT_SIZE, TEXT_SIZES, Tool } from "./types";

const panel = "bg-surface-raised border border-border rounded-xl card-shadow-lg";

function ToolButton({
  active,
  disabled,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`flex size-8 shrink-0 items-center justify-center rounded-lg transition-[color,background-color,transform] duration-100 active:scale-90 disabled:pointer-events-none disabled:opacity-35 ${
        active
          ? "bg-accent text-white"
          : "text-muted-strong hover:bg-surface-hover hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

function Swatch({
  color,
  active,
  title,
  onClick,
}: {
  color: string;
  active: boolean;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className="flex size-7 shrink-0 items-center justify-center rounded-lg transition-transform duration-100 hover:bg-surface-hover active:scale-90"
    >
      <span
        className={`size-[18px] rounded-full border border-white/10 transition-shadow ${
          active ? "ring-2 ring-accent ring-offset-2 ring-offset-surface-raised" : ""
        }`}
        style={{ background: color }}
      />
    </button>
  );
}

function Divider() {
  return <div className="mx-0.5 h-5 w-px shrink-0 self-center bg-border" />;
}

export function Toolbar({
  tool,
  onTool,
  full,
  onImage,
  penColor,
  onPenColor,
  penWidth,
  onPenWidth,
  stickyColor,
  onStickyColor,
}: {
  tool: Tool;
  onTool: (t: Tool) => void;
  full: boolean;
  onImage: () => void;
  penColor: StrokeColor;
  onPenColor: (c: StrokeColor) => void;
  penWidth: number;
  onPenWidth: (w: number) => void;
  stickyColor: StickyColor;
  onStickyColor: (c: StickyColor) => void;
}) {
  const fullNote = full ? " — the board is full" : "";
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-3">
      <div className={`pointer-events-auto flex items-center gap-0.5 p-1 ${panel}`}>
        <ToolButton active={tool === "select"} title="Select (V)" onClick={() => onTool("select")}>
          <MousePointer2 size={15} />
        </ToolButton>
        <ToolButton active={tool === "hand"} title="Hand (H)" onClick={() => onTool("hand")}>
          <Hand size={15} />
        </ToolButton>
        <Divider />
        <ToolButton
          active={tool === "sticky"}
          disabled={full}
          title={`Sticky note (S)${fullNote}`}
          onClick={() => onTool("sticky")}
        >
          <StickyNote size={15} />
        </ToolButton>
        <ToolButton
          active={tool === "text"}
          disabled={full}
          title={`Text (T)${fullNote}`}
          onClick={() => onTool("text")}
        >
          <Type size={15} />
        </ToolButton>
        <ToolButton
          active={tool === "pen"}
          disabled={full}
          title={`Pen (P)${fullNote}`}
          onClick={() => onTool("pen")}
        >
          <PenLine size={15} />
        </ToolButton>
        <ToolButton disabled={full} title={`Image (I)${fullNote}`} onClick={onImage}>
          <ImagePlus size={15} />
        </ToolButton>
      </div>

      {tool === "pen" && (
        <div className={`pointer-events-auto flex animate-fade-up items-center gap-0.5 p-1 ${panel}`}>
          {STROKE_COLOR_KEYS.map((key) => (
            <Swatch
              key={key}
              color={STROKE_COLORS[key]}
              active={penColor === key}
              title={key === "ink" ? "Ink" : key[0].toUpperCase() + key.slice(1)}
              onClick={() => onPenColor(key)}
            />
          ))}
          <Divider />
          {STROKE_WIDTHS.map((w, i) => (
            <button
              key={w}
              type="button"
              title={["Thin", "Medium", "Thick"][i]}
              aria-label={["Thin", "Medium", "Thick"][i]}
              aria-pressed={penWidth === w}
              onClick={() => onPenWidth(w)}
              className={`flex size-7 items-center justify-center rounded-lg ${
                penWidth === w ? "bg-accent-soft text-accent" : "text-muted-strong hover:bg-surface-hover"
              }`}
            >
              <span
                className="rounded-full bg-current"
                style={{ width: 4 + i * 3, height: 4 + i * 3 }}
              />
            </button>
          ))}
        </div>
      )}

      {tool === "sticky" && (
        <div className={`pointer-events-auto flex animate-fade-up items-center gap-0.5 p-1 ${panel}`}>
          {STICKY_COLOR_KEYS.map((key) => (
            <Swatch
              key={key}
              color={STICKY_COLORS[key].bg}
              active={stickyColor === key}
              title={key[0].toUpperCase() + key.slice(1)}
              onClick={() => onStickyColor(key)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ZoomControls({
  scale,
  onZoomIn,
  onZoomOut,
  onReset,
  onFit,
}: {
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onFit: () => void;
}) {
  return (
    <div
      className={`pointer-events-auto absolute right-3 bottom-3 z-20 flex items-center gap-0.5 p-1 ${panel}`}
    >
      <ToolButton title="Zoom out (⌘−)" onClick={onZoomOut}>
        <Minus size={15} />
      </ToolButton>
      <button
        type="button"
        title="Zoom to 100%"
        onClick={onReset}
        className="h-8 min-w-12 rounded-lg px-1.5 font-mono text-[12px] font-medium text-muted-strong tabular-nums hover:bg-surface-hover hover:text-foreground"
      >
        {Math.round(scale * 100)}%
      </button>
      <ToolButton title="Zoom in (⌘+)" onClick={onZoomIn}>
        <Plus size={15} />
      </ToolButton>
      <Divider />
      <ToolButton title="Fit board (⌘0)" onClick={onFit}>
        <Maximize size={14} />
      </ToolButton>
    </div>
  );
}

export function CapacityChip({ count }: { count: number }) {
  const full = count >= MAX_ITEMS;
  const pct = Math.min(1, count / MAX_ITEMS);
  return (
    <div
      className={`pointer-events-auto absolute bottom-3 left-3 z-20 flex h-10 max-w-[calc(100%-13rem)] items-center gap-2 px-3 text-[12px] ${panel}`}
      title={`${count} of ${MAX_ITEMS} items. The board is finite on purpose — keep what matters.`}
    >
      {full ? (
        <span className="truncate font-medium text-danger">
          The board is full — clear something first.
        </span>
      ) : (
        <>
          <span className="relative h-1 w-8 shrink-0 overflow-hidden rounded-full bg-surface-hover">
            <span
              className={`absolute inset-y-0 left-0 rounded-full ${pct > 0.85 ? "bg-status-hold" : "bg-muted"}`}
              style={{ width: `${pct * 100}%` }}
            />
          </span>
          <span className="font-mono font-medium text-muted-strong tabular-nums">
            {count} <span className="text-muted">/ {MAX_ITEMS}</span>
          </span>
        </>
      )}
    </div>
  );
}

export function ContextBar({
  item,
  left,
  top,
  onColor,
  onFontSize,
  onFront,
  onDelete,
}: {
  item: BoardItem;
  left: number;
  top: number;
  onColor: (color: string) => void;
  onFontSize: (size: number) => void;
  onFront: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={`pointer-events-auto absolute z-30 flex -translate-x-1/2 animate-fade-up items-center gap-0.5 p-1 ${panel}`}
      style={{ left, top }}
      onPointerDown={(e) => e.preventDefault()}
    >
      {item.kind === "sticky" &&
        STICKY_COLOR_KEYS.map((key) => (
          <Swatch
            key={key}
            color={STICKY_COLORS[key].bg}
            active={(item.color ?? "yellow") === key}
            title={key[0].toUpperCase() + key.slice(1)}
            onClick={() => onColor(key)}
          />
        ))}
      {item.kind === "stroke" &&
        STROKE_COLOR_KEYS.map((key) => (
          <Swatch
            key={key}
            color={STROKE_COLORS[key]}
            active={(item.color ?? "ink") === key}
            title={key === "ink" ? "Ink" : key[0].toUpperCase() + key.slice(1)}
            onClick={() => onColor(key)}
          />
        ))}
      {item.kind === "text" &&
        TEXT_SIZES.map((s) => {
          const active = (item.fontSize ?? DEFAULT_TEXT_SIZE) === s.value;
          return (
            <button
              key={s.value}
              type="button"
              title={`Text size ${s.label}`}
              aria-pressed={active}
              onClick={() => onFontSize(s.value)}
              className={`h-7 min-w-7 rounded-lg px-1.5 text-[12px] font-semibold ${
                active ? "bg-accent-soft text-accent" : "text-muted-strong hover:bg-surface-hover"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      {item.kind !== "image" && <Divider />}
      <ToolButton title="Bring to front" onClick={onFront}>
        <ArrowUpToLine size={15} />
      </ToolButton>
      <HoldButton
        variant="quiet"
        size="icon"
        title="Hold to delete (or ⌫)"
        aria-label="Hold to delete"
        onConfirm={onDelete}
      >
        <Trash2 size={15} />
      </HoldButton>
    </div>
  );
}
