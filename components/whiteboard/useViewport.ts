"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clamp } from "@/lib/whiteboard";
import { MAX_SCALE, Rect, Size, View, clampView, fitView, frameView, minScale, zoomAt } from "./geometry";

/** Safari's non-standard trackpad pinch events. */
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

/**
 * Pan / zoom state for the whiteboard viewport.
 * - Fits the whole sheet on first measure, and again on resize until the user moves the view.
 * - Wheel pans; ⌘/ctrl+wheel (and trackpad pinch) zooms at the pointer.
 */
export function useViewport() {
  const elRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [view, setViewState] = useState<View | null>(null);
  const viewRef = useRef<View | null>(null);
  const sizeRef = useRef<Size | null>(null);
  const userMovedRef = useRef(false);
  /** What the automatic view frames until the user moves: content bounds, or null = whole board. */
  const autoTargetRef = useRef<Rect | null>(null);

  /** Apply a view (clamped). `byUser` stops automatic re-fitting on resize. */
  const setView = useCallback((v: View, byUser = true) => {
    const s = sizeRef.current;
    if (!s) return;
    const next = clampView(v, s);
    viewRef.current = next;
    setViewState(next);
    if (byUser) userMovedRef.current = true;
  }, []);

  /** Zoom to `scale` around a point in viewport pixels (defaults to the centre). */
  const zoomTo = useCallback(
    (scale: number, px?: number, py?: number) => {
      const v = viewRef.current;
      const s = sizeRef.current;
      if (!v || !s) return;
      const target = clamp(scale, minScale(s), MAX_SCALE);
      setView(zoomAt(v, px ?? s.width / 2, py ?? s.height / 2, target));
    },
    [setView],
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const v = viewRef.current;
      if (v) zoomTo(v.scale * factor);
    },
    [zoomTo],
  );

  const fit = useCallback(() => {
    const s = sizeRef.current;
    if (!s) return;
    const f = fitView(s);
    viewRef.current = f;
    setViewState(f);
    userMovedRef.current = false;
    autoTargetRef.current = null;
  }, []);

  /** Frame `content` (or the whole board) unless the user has already moved the view. */
  const frameContent = useCallback((content: Rect | null) => {
    autoTargetRef.current = content;
    const s = sizeRef.current;
    if (!s || userMovedRef.current) return;
    const f = frameView(s, content);
    viewRef.current = f;
    setViewState(f);
  }, []);

  // Measure the viewport; fit on first measure and on resize if the user hasn't moved.
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const s = { width: rect.width, height: rect.height };
      sizeRef.current = s;
      setSize(s);
      const v = viewRef.current;
      if (!v || !userMovedRef.current) {
        const f = frameView(s, autoTargetRef.current);
        viewRef.current = f;
        setViewState(f);
      } else {
        const next = clampView(v, s);
        viewRef.current = next;
        setViewState(next);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel + Safari gesture listeners must be non-passive so they can preventDefault.
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      if (!v) return;
      const rect = el.getBoundingClientRect();
      let dx = e.deltaX;
      let dy = e.deltaY;
      if (e.deltaMode === 1) {
        dx *= 16;
        dy *= 16;
      } else if (e.deltaMode === 2) {
        dx *= rect.width;
        dy *= rect.height;
      }
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-clamp(dy, -60, 60) * 0.01);
        zoomTo(v.scale * factor, e.clientX - rect.left, e.clientY - rect.top);
      } else {
        if (e.shiftKey && dx === 0) {
          dx = dy;
          dy = 0;
        }
        setView({ ...v, x: v.x - dx, y: v.y - dy });
      }
    };

    let gestureStartScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartScale = viewRef.current?.scale ?? 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      // Touch devices pinch through pointer events instead (handled by the board).
      if (navigator.maxTouchPoints > 0) return;
      const g = e as GestureEvent;
      const rect = el.getBoundingClientRect();
      zoomTo(gestureStartScale * g.scale, g.clientX - rect.left, g.clientY - rect.top);
    };
    const onGestureEnd = (e: Event) => e.preventDefault();

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart, { passive: false });
    el.addEventListener("gesturechange", onGestureChange, { passive: false });
    el.addEventListener("gestureend", onGestureEnd, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
    };
  }, [setView, zoomTo]);

  return { elRef, size, view, viewRef, setView, zoomTo, zoomBy, fit, frameContent };
}
