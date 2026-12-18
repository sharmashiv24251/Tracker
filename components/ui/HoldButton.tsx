"use client";

import { ButtonHTMLAttributes, ReactNode, useCallback, useEffect, useRef, useState } from "react";

/**
 * Hold-to-confirm button for anything destructive. Press and hold (mouse, touch, or Space /
 * Enter) and a fill runs 0 → 100% over `duration` ms; `onConfirm` fires only when it reaches
 * the end. Let go early and the fill drains back and nothing happens, so a stray click or tap
 * can never delete anything.
 */
export function HoldButton({
  onConfirm,
  duration = 300,
  children,
  holdingLabel = null,
  variant = "danger",
  size = "md",
  className = "",
  disabled,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onConfirm: () => void;
  duration?: number;
  children: ReactNode;
  /** Shown while the fill is running. Default `null` keeps `children` (the hold is short). */
  holdingLabel?: ReactNode | null;
  /** `danger`: solid red button. `quiet`: ghost button that turns red as it fills (icon rows). */
  variant?: "danger" | "quiet";
  size?: "sm" | "md" | "icon";
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const raf = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef(0);
  const fired = useRef(false);
  const progressRef = useRef(0);

  const stopLoop = () => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  const begin = useCallback(() => {
    if (disabled || holding) return;
    fired.current = false;
    setHolding(true);
    stopLoop();
    // Resume from wherever a drain left the fill, so quick re-presses feel continuous.
    start.current = performance.now() - progressRef.current * duration;
    // A timer decides when it fires (exact even if frames are slow); frames only paint the fill.
    timer.current = setTimeout(
      () => {
        stopLoop();
        fired.current = true;
        progressRef.current = 1;
        setProgress(1);
        setHolding(false);
        if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(20);
        onConfirm();
      },
      Math.max(0, (1 - progressRef.current) * duration),
    );
    const tick = (now: number) => {
      const p = Math.min(1, (now - start.current) / duration);
      progressRef.current = p;
      setProgress(p);
      if (p < 1) raf.current = requestAnimationFrame(tick);
      else raf.current = null;
    };
    raf.current = requestAnimationFrame(tick);
  }, [disabled, holding, duration, onConfirm]);

  const cancel = useCallback(() => {
    if (fired.current) return;
    const wasHolding = timer.current !== null;
    stopLoop();
    setHolding(false);
    // Drain back to empty quickly, from the true fill (frames can lag behind the clock).
    const from = wasHolding
      ? Math.min(1, (performance.now() - start.current) / duration)
      : progressRef.current;
    if (from <= 0) return;
    const t0 = performance.now();
    const drain = (now: number) => {
      const p = Math.max(0, from - (now - t0) / 150);
      progressRef.current = p;
      setProgress(p);
      if (p > 0) raf.current = requestAnimationFrame(drain);
      else raf.current = null;
    };
    raf.current = requestAnimationFrame(drain);
  }, [duration]);

  useEffect(() => stopLoop, []);

  const sizeClass =
    size === "icon"
      ? "size-8 justify-center"
      : size === "sm"
        ? "h-8 px-3 text-[13px] gap-1.5"
        : "h-9 px-3.5 text-[13px] gap-2";

  const base =
    variant === "danger"
      ? "bg-danger-soft text-danger border border-danger/30"
      : "text-muted-strong hover:bg-danger-soft hover:text-danger";

  const pct = Math.round(progress * 100);
  const showHolding = holding && holdingLabel !== null && size !== "icon";

  return (
    <button
      type="button"
      {...props}
      disabled={disabled}
      aria-label={props["aria-label"] ?? (typeof children === "string" ? `Hold to ${children.toLowerCase()}` : undefined)}
      title={props.title ?? "Press and hold"}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        begin();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          begin();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") cancel();
      }}
      onBlur={cancel}
      className={`hold-btn relative isolate inline-flex items-center overflow-hidden rounded-lg font-medium transition-[transform,color,background-color] duration-100 disabled:pointer-events-none disabled:opacity-50 ${
        holding ? "scale-[0.97]" : ""
      } ${progress > 0 && variant === "quiet" ? "bg-danger-soft text-danger" : ""} ${base} ${sizeClass} ${className}`}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 -z-10 bg-danger"
        style={{ width: `${pct}%` }}
      />
      {/* Both labels share one grid cell so the button never changes width mid-hold. */}
      <span
        className={`relative grid whitespace-nowrap ${progress > 0.5 ? "text-white" : ""}`}
      >
        <span
          className={`inline-flex items-center justify-center gap-1.5 [grid-area:1/1] ${
            showHolding ? "invisible" : ""
          }`}
        >
          {children}
        </span>
        {holdingLabel !== null && size !== "icon" && (
          <span
            aria-hidden
            className={`inline-flex items-center justify-center [grid-area:1/1] ${
              showHolding ? "" : "invisible"
            }`}
          >
            {holdingLabel}
          </span>
        )}
      </span>
    </button>
  );
}
