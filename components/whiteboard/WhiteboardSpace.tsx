"use client";

import {
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useMutation } from "convex/react";
import { ImagePlus, Loader2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useIdentity } from "@/lib/identity";
import { compressImage } from "@/lib/image";
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  DEFAULT_STICKY_COLOR,
  DEFAULT_STROKE_COLOR,
  MAX_ITEMS,
  MIN_ITEM_SIZE,
  STROKE_WIDTHS,
  StickyColor,
  StrokeColor,
  clamp,
} from "@/lib/whiteboard";
import {
  MAX_SCALE,
  Point,
  Rect,
  View,
  boardToScreenRect,
  clampRectToBoard,
  minScale,
  normaliseStroke,
  screenToBoard,
  smoothPath,
} from "./geometry";
import { ItemView, strokeColor } from "./ItemView";
import { CapacityChip, ContextBar, Toolbar, ZoomControls } from "./Toolbar";
import {
  BoardItem,
  DEFAULT_TEXT_SIZE,
  IMAGE_MAX_HEIGHT,
  IMAGE_WIDTH,
  ItemPatch,
  STICKY_SIZE,
  TEXT_WIDTH,
  Tool,
} from "./types";
import { useBoardSync } from "./useBoardSync";
import { useViewport } from "./useViewport";

const FULL_MESSAGE = "The board is full — clear something first.";
const TAP_SLOP = 4;
const TEXT_DEBOUNCE_MS = 400;
const ZOOM_STEP = 1.25;

type Gesture =
  | { type: "pan"; pointerId: number; start: Point; startView: View; moved: boolean; tapDeselect: boolean }
  | {
      type: "move";
      pointerId: number;
      ckey: string;
      kind: BoardItem["kind"];
      start: Point;
      startBoard: Point;
      origin: Rect;
      moved: boolean;
      wasSelected: boolean;
      last: { x: number; y: number } | null;
    }
  | {
      type: "resize";
      pointerId: number;
      ckey: string;
      kind: BoardItem["kind"];
      startBoard: Point;
      origin: Rect;
      last: { w: number; h: number } | null;
    }
  | { type: "draw"; pointerId: number; points: Point[] }
  | {
      type: "place";
      pointerId: number;
      start: Point;
      kind: "sticky" | "text";
      moved: boolean;
      /** Text tool pressed on an existing text item: edit it instead of placing a new one. */
      editKey: string | null;
    }
  | { type: "pinch"; startView: View; startDist: number; startMid: Point }
  /** Fingers still down after a pinch; ignore them until all are lifted. */
  | { type: "idle" };

type Upload = { key: string; x: number; y: number; w: number; h: number };

function isTypingTarget(el: EventTarget | Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el as HTMLInputElement).type;
    return !["button", "checkbox", "radio", "range", "submit", "reset", "file", "color"].includes(type);
  }
  return false;
}

function blurActive() {
  const el = document.activeElement;
  if (el instanceof HTMLElement) el.blur();
}

let uploadSeq = 0;

export function WhiteboardSpace() {
  const { me } = useIdentity();
  const { elRef, size, view, viewRef, setView, zoomTo, zoomBy, fit, frameContent } = useViewport();

  // --- toast -----------------------------------------------------------------------------
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const onError = useCallback(
    (err: unknown) => {
      console.error(err);
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg.includes("Board is full") ? FULL_MESSAGE : "Couldn't save that change — try again.");
    },
    [showToast],
  );

  const board = useBoardSync({ authorName: me?.name ?? null, onError });
  const { create: createItem, update: updateItem, remove: removeItem } = board;
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);

  // --- local state -----------------------------------------------------------------------
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, ItemPatch>>({});
  const [draft, setDraft] = useState<Point[] | null>(null);
  const [penColor, setPenColor] = useState<StrokeColor>(DEFAULT_STROKE_COLOR);
  const [penWidth, setPenWidth] = useState<number>(STROKE_WIDTHS[1]);
  const [stickyColor, setStickyColor] = useState<StickyColor>(DEFAULT_STICKY_COLOR);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [measured, setMeasured] = useState<Record<string, number>>({});
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [activeGesture, setActiveGesture] = useState<Gesture["type"] | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const measuredRef = useRef<Record<string, number>>({});
  const textTimers = useRef(new Map<string, number>());
  const pendingText = useRef(new Map<string, string>());

  const loaded = board.items !== undefined;
  const items = useMemo<BoardItem[]>(
    () =>
      (board.items ?? []).map((i) => {
        const o = overrides[i.ckey];
        return o ? { ...i, ...o } : i;
      }),
    [board.items, overrides],
  );
  const count = items.length + uploads.length;
  const full = count >= MAX_ITEMS;
  const maxZ = items.reduce((m, i) => Math.max(m, i.z), 0);
  const selectedItem = selected ? (items.find((i) => i.ckey === selected) ?? null) : null;

  /** Latest values for callbacks that outlive a render (timers, async uploads). */
  const latest = useRef({ items, maxZ, count, meId: me?._id as Id<"people"> | undefined });
  useEffect(() => {
    latest.current = { items, maxZ, count, meId: me?._id };
  });

  // Once the board has loaded, frame its content (or the whole board when empty).
  const framedRef = useRef(false);
  useLayoutEffect(() => {
    if (framedRef.current || !board.items) return;
    framedRef.current = true;
    if (board.items.length === 0) {
      frameContent(null);
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const i of board.items) {
      minX = Math.min(minX, i.x);
      minY = Math.min(minY, i.y);
      maxX = Math.max(maxX, i.x + i.w);
      maxY = Math.max(maxY, i.y + i.h);
    }
    frameContent({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
  }, [board.items, frameContent]);

  const heightOf = useCallback(
    (item: BoardItem) =>
      item.kind === "text" ? (measured[item.ckey] ?? item.h) : item.h,
    [measured],
  );

  // --- committing ------------------------------------------------------------------------
  const commit = useCallback(
    (ckey: string, patch: ItemPatch) => {
      const res = updateItem(ckey, patch);
      const clear = () =>
        setOverrides((prev) => {
          const cur = prev[ckey];
          if (!cur) return prev;
          const next: ItemPatch = { ...cur };
          for (const k of Object.keys(patch) as (keyof ItemPatch)[]) {
            if (next[k] === patch[k]) delete next[k];
          }
          const out = { ...prev };
          if (Object.keys(next).length) out[ckey] = next;
          else delete out[ckey];
          return out;
        });
      if (res.immediate) clear();
      else void res.done.then(clear);
    },
    [updateItem],
  );

  const setOverride = useCallback((ckey: string, patch: ItemPatch) => {
    setOverrides((prev) => ({ ...prev, [ckey]: { ...prev[ckey], ...patch } }));
  }, []);

  const dropGeometryOverride = useCallback((ckey: string) => {
    setOverrides((prev) => {
      const cur = prev[ckey];
      if (!cur) return prev;
      const rest: ItemPatch = { ...cur };
      delete rest.x;
      delete rest.y;
      delete rest.w;
      delete rest.h;
      const out = { ...prev };
      if (Object.keys(rest).length) out[ckey] = rest;
      else delete out[ckey];
      return out;
    });
  }, []);

  const flushText = useCallback(
    (ckey: string) => {
      window.clearTimeout(textTimers.current.get(ckey));
      textTimers.current.delete(ckey);
      const text = pendingText.current.get(ckey);
      if (text === undefined) return;
      pendingText.current.delete(ckey);
      const item = latest.current.items.find((i) => i.ckey === ckey);
      const patch: ItemPatch = { text };
      const h = measuredRef.current[ckey];
      if (item?.kind === "text" && h) patch.h = Math.round(h);
      commit(ckey, patch);
    },
    [commit],
  );

  const onTextChange = useCallback(
    (ckey: string, text: string) => {
      setOverride(ckey, { text });
      pendingText.current.set(ckey, text);
      window.clearTimeout(textTimers.current.get(ckey));
      textTimers.current.set(
        ckey,
        window.setTimeout(() => flushText(ckey), TEXT_DEBOUNCE_MS),
      );
    },
    [setOverride, flushText],
  );

  const onEditEnd = useCallback(
    (ckey: string) => {
      flushText(ckey);
      const item = latest.current.items.find((i) => i.ckey === ckey);
      if (item?.kind === "text" && !(item.text ?? "").trim()) {
        removeItem(ckey);
        setSelected((s) => (s === ckey ? null : s));
      }
      setOverrides((prev) => {
        const cur = prev[ckey];
        if (!cur || cur.text === undefined) return prev;
        const rest: ItemPatch = { ...cur };
        delete rest.text;
        const out = { ...prev };
        if (Object.keys(rest).length) out[ckey] = rest;
        else delete out[ckey];
        return out;
      });
      setEditing((e) => (e === ckey ? null : e));
    },
    [flushText, removeItem],
  );

  const onMeasure = useCallback((ckey: string, height: number) => {
    measuredRef.current[ckey] = height;
    setMeasured((prev) => (prev[ckey] === height ? prev : { ...prev, [ckey]: height }));
  }, []);

  // Flush unsaved text when leaving the whiteboard.
  useEffect(() => {
    const timers = textTimers.current;
    const texts = pendingText.current;
    return () => {
      for (const t of timers.values()) window.clearTimeout(t);
      for (const [ckey, text] of texts) updateItem(ckey, { text });
      texts.clear();
    };
  }, [updateItem]);

  // --- creating --------------------------------------------------------------------------
  const viewportCentre = useCallback((): Point => {
    const v = viewRef.current;
    const s = size;
    if (!v || !s) return { x: BOARD_WIDTH / 2, y: BOARD_HEIGHT / 2 };
    return screenToBoard(v, s.width / 2, s.height / 2);
  }, [viewRef, size]);

  const placeSticky = useCallback(
    (at: Point, text = "") => {
      if (latest.current.count >= MAX_ITEMS) {
        showToast(FULL_MESSAGE);
        return null;
      }
      const w = STICKY_SIZE;
      const h = STICKY_SIZE;
      const pos = clampRectToBoard(Math.round(at.x - w / 2), Math.round(at.y - h / 2), w, h);
      const ckey = createItem({
        kind: "sticky",
        ...pos,
        w,
        h,
        z: latest.current.maxZ + 1,
        text,
        color: stickyColor,
        authorId: latest.current.meId,
      });
      return ckey;
    },
    [createItem, showToast, stickyColor],
  );

  const placeText = useCallback(
    (at: Point) => {
      if (latest.current.count >= MAX_ITEMS) {
        showToast(FULL_MESSAGE);
        return null;
      }
      const w = TEXT_WIDTH;
      const h = Math.round(DEFAULT_TEXT_SIZE * 1.3);
      const pos = clampRectToBoard(Math.round(at.x), Math.round(at.y - h / 2), w, h);
      return createItem({
        kind: "text",
        ...pos,
        w,
        h,
        z: latest.current.maxZ + 1,
        text: "",
        fontSize: DEFAULT_TEXT_SIZE,
        authorId: latest.current.meId,
      });
    },
    [createItem, showToast],
  );

  const uploadOne = useCallback(
    async (file: File, centre: Point, selectAfter: boolean) => {
      const key = `up_${++uploadSeq}`;
      const ph = clampRectToBoard(
        Math.round(centre.x - IMAGE_WIDTH / 2),
        Math.round(centre.y - 120),
        IMAGE_WIDTH,
        240,
      );
      setUploads((u) => [...u, { key, ...ph, w: IMAGE_WIDTH, h: 240 }]);
      try {
        const { blob, width, height } = await compressImage(file, { maxDimension: 1600 });
        let w = Math.min(IMAGE_WIDTH, width);
        let h = (w * height) / width;
        if (h > IMAGE_MAX_HEIGHT) {
          h = IMAGE_MAX_HEIGHT;
          w = (h * width) / height;
        }
        w = Math.max(MIN_ITEM_SIZE, Math.round(w));
        h = Math.max(MIN_ITEM_SIZE, Math.round(h));
        const pos = clampRectToBoard(Math.round(centre.x - w / 2), Math.round(centre.y - h / 2), w, h);
        setUploads((u) => u.map((x) => (x.key === key ? { key, ...pos, w, h } : x)));

        const uploadUrl = await generateUploadUrl();
        const res = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": "image/webp" },
          body: blob,
        });
        if (!res.ok) throw new Error("Upload failed");
        const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };

        const preview = URL.createObjectURL(blob);
        window.setTimeout(() => URL.revokeObjectURL(preview), 5 * 60_000);
        const ckey = createItem(
          {
            kind: "image",
            ...pos,
            w,
            h,
            z: latest.current.maxZ + 1,
            storageId,
            authorId: latest.current.meId,
          },
          { url: preview },
        );
        if (selectAfter) {
          setSelected(ckey);
          setTool("select");
        }
      } catch (err) {
        console.error(err);
        showToast("Couldn't add that image.");
      } finally {
        setUploads((u) => u.filter((x) => x.key !== key));
      }
    },
    [createItem, generateUploadUrl, showToast],
  );

  const addImages = useCallback(
    (files: File[], at: Point | null) => {
      const images = files.filter((f) => f.type.startsWith("image/"));
      if (images.length === 0) return;
      const centre = at ?? viewportCentre();
      let room = MAX_ITEMS - latest.current.count;
      images.forEach((file, i) => {
        if (room <= 0) {
          if (i === 0 || room === 0) showToast(FULL_MESSAGE);
          room = -1;
          return;
        }
        room--;
        void uploadOne(file, { x: centre.x + i * 28, y: centre.y + i * 28 }, images.length === 1);
      });
    },
    [uploadOne, viewportCentre, showToast],
  );

  const openFilePicker = useCallback(() => {
    if (latest.current.count >= MAX_ITEMS) {
      showToast(FULL_MESSAGE);
      return;
    }
    fileInputRef.current?.click();
  }, [showToast]);

  // --- selection actions -----------------------------------------------------------------
  const deleteSelected = useCallback(() => {
    if (!selected) return;
    removeItem(selected);
    setSelected(null);
    setEditing(null);
  }, [selected, removeItem]);

  const bringToFront = useCallback(() => {
    if (!selectedItem) return;
    if (selectedItem.z === maxZ && items.filter((i) => i.z === maxZ).length === 1) return;
    commit(selectedItem.ckey, { z: maxZ + 1 });
  }, [selectedItem, maxZ, items, commit]);

  const chooseTool = useCallback((t: Tool) => {
    setTool(t);
    if (t !== "select") {
      blurActive();
      setEditing(null);
    }
  }, []);

  // --- pointer handling ------------------------------------------------------------------
  const localPoint = (clientX: number, clientY: number): Point => {
    const rect = elRef.current?.getBoundingClientRect();
    return rect ? { x: clientX - rect.left, y: clientY - rect.top } : { x: clientX, y: clientY };
  };

  const abortGesture = () => {
    const g = gestureRef.current;
    if (!g) return;
    if (g.type === "move" || g.type === "resize") dropGeometryOverride(g.ckey);
    if (g.type === "draw") setDraft(null);
    gestureRef.current = null;
  };

  const startPinch = () => {
    const v = viewRef.current;
    const pts = [...pointersRef.current.values()];
    if (!v || pts.length < 2) return;
    abortGesture();
    const [a, b] = pts;
    gestureRef.current = {
      type: "pinch",
      startView: v,
      startDist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
    setActiveGesture("pinch");
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
    const target = e.target as Element;
    if (target.closest("textarea")) return;
    const itemEl = target.closest("[data-item-key]");
    const ckey = itemEl?.getAttribute("data-item-key") ?? null;

    if (editing) {
      // A press on the edited note's padding keeps editing; anywhere else ends it.
      if (ckey === editing && tool === "select") {
        e.preventDefault();
        return;
      }
      blurActive();
    }

    // A primary pointer going down means no other pointer is really down: drop anything stale
    // (e.g. a pointerup that never arrived) so a gesture can never get stuck.
    if (e.isPrimary && pointersRef.current.size > 0) {
      abortGesture();
      pointersRef.current.clear();
      setActiveGesture(null);
    }

    const pt = localPoint(e.clientX, e.clientY);
    pointersRef.current.set(e.pointerId, pt);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer already gone.
    }
    if (pointersRef.current.size === 2) {
      startPinch();
      return;
    }
    if (pointersRef.current.size > 2 || gestureRef.current) return;

    const v = viewRef.current;
    if (!v) return;
    const bp = screenToBoard(v, pt.x, pt.y);
    if (e.button === 1) e.preventDefault();

    if (e.button === 1 || spaceHeld || tool === "hand") {
      gestureRef.current = { type: "pan", pointerId: e.pointerId, start: pt, startView: v, moved: false, tapDeselect: false };
      return;
    }

    if (tool === "pen") {
      if (full) {
        showToast(FULL_MESSAGE);
        return;
      }
      const p = { x: clamp(bp.x, 0, BOARD_WIDTH), y: clamp(bp.y, 0, BOARD_HEIGHT) };
      gestureRef.current = { type: "draw", pointerId: e.pointerId, points: [p] };
      setDraft([p]);
      setActiveGesture("draw");
      return;
    }

    if (tool === "sticky" || tool === "text") {
      const hit = ckey ? items.find((i) => i.ckey === ckey) : undefined;
      gestureRef.current = {
        type: "place",
        pointerId: e.pointerId,
        start: pt,
        kind: tool,
        moved: false,
        editKey: tool === "text" && hit?.kind === "text" ? hit.ckey : null,
      };
      return;
    }

    // Select tool.
    if (target.closest("[data-handle]") && selectedItem) {
      gestureRef.current = {
        type: "resize",
        pointerId: e.pointerId,
        ckey: selectedItem.ckey,
        kind: selectedItem.kind,
        startBoard: bp,
        origin: { x: selectedItem.x, y: selectedItem.y, w: selectedItem.w, h: heightOf(selectedItem) },
        last: null,
      };
      setActiveGesture("resize");
      return;
    }

    const item = ckey ? items.find((i) => i.ckey === ckey) : undefined;
    if (item) {
      const wasSelected = selected === item.ckey;
      setSelected(item.ckey);
      gestureRef.current = {
        type: "move",
        pointerId: e.pointerId,
        ckey: item.ckey,
        kind: item.kind,
        start: pt,
        startBoard: bp,
        origin: { x: item.x, y: item.y, w: item.w, h: heightOf(item) },
        moved: false,
        wasSelected,
        last: null,
      };
      return;
    }

    gestureRef.current = { type: "pan", pointerId: e.pointerId, start: pt, startView: v, moved: false, tapDeselect: true };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    const pt = localPoint(e.clientX, e.clientY);
    pointers.set(e.pointerId, pt);
    const g = gestureRef.current;
    if (!g || g.type === "idle") return;

    if (g.type === "pinch") {
      const pts = [...pointers.values()];
      if (pts.length < 2) return;
      const [a, b] = pts;
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s0 = g.startView;
      const scale = s0.scale * (dist / g.startDist);
      const bx = (g.startMid.x - s0.x) / s0.scale;
      const by = (g.startMid.y - s0.y) / s0.scale;
      // Clamp the scale first so the anchor stays under the fingers at the limits.
      const clampedScale = size ? clamp(scale, minScale(size), MAX_SCALE) : scale;
      setView({ scale: clampedScale, x: mid.x - bx * clampedScale, y: mid.y - by * clampedScale });
      return;
    }

    if (g.pointerId !== e.pointerId) return;
    const v = viewRef.current;
    if (!v) return;

    switch (g.type) {
      case "pan": {
        const dx = pt.x - g.start.x;
        const dy = pt.y - g.start.y;
        if (!g.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
        if (!g.moved) {
          g.moved = true;
          setActiveGesture("pan");
        }
        setView({ ...g.startView, x: g.startView.x + dx, y: g.startView.y + dy });
        return;
      }
      case "move": {
        if (!g.moved && Math.hypot(pt.x - g.start.x, pt.y - g.start.y) < TAP_SLOP) return;
        if (!g.moved) {
          g.moved = true;
          setActiveGesture("move");
        }
        const bp = screenToBoard(v, pt.x, pt.y);
        const pos = clampRectToBoard(
          Math.round(g.origin.x + bp.x - g.startBoard.x),
          Math.round(g.origin.y + bp.y - g.startBoard.y),
          g.origin.w,
          g.origin.h,
        );
        g.last = pos;
        setOverride(g.ckey, pos);
        return;
      }
      case "resize": {
        const bp = screenToBoard(v, pt.x, pt.y);
        const dx = bp.x - g.startBoard.x;
        const dy = bp.y - g.startBoard.y;
        const o = g.origin;
        const maxW = BOARD_WIDTH - o.x;
        const maxH = BOARD_HEIGHT - o.y;
        let w: number;
        let h: number;
        if (g.kind === "image" || g.kind === "stroke") {
          const ratio = o.w / Math.max(1, o.h);
          w = Math.max(o.w + dx, (o.h + dy) * ratio);
          const minW = ratio >= 1 ? MIN_ITEM_SIZE : MIN_ITEM_SIZE * ratio;
          w = clamp(w, minW, Math.min(maxW, maxH * ratio));
          h = w / ratio;
        } else if (g.kind === "text") {
          w = clamp(o.w + dx, 60, maxW);
          h = o.h;
        } else {
          w = clamp(o.w + dx, 80, maxW);
          h = clamp(o.h + dy, 80, maxH);
        }
        const next = { w: Math.round(w), h: Math.round(h) };
        g.last = next;
        setOverride(g.ckey, g.kind === "text" ? { w: next.w } : next);
        return;
      }
      case "draw": {
        const native = e.nativeEvent;
        const events =
          typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
        const samples = events.length ? events : [native];
        let changed = false;
        for (const s of samples) {
          const lp = localPoint(s.clientX, s.clientY);
          const raw = screenToBoard(v, lp.x, lp.y);
          const p = { x: clamp(raw.x, 0, BOARD_WIDTH), y: clamp(raw.y, 0, BOARD_HEIGHT) };
          const last = g.points[g.points.length - 1];
          if (Math.hypot(p.x - last.x, p.y - last.y) * v.scale < 1.5) continue;
          g.points.push(p);
          changed = true;
        }
        if (changed) setDraft(g.points.slice());
        return;
      }
      case "place": {
        if (Math.hypot(pt.x - g.start.x, pt.y - g.start.y) > 8) g.moved = true;
        return;
      }
    }
  };

  const finishGesture = (g: Gesture, cancelled: boolean) => {
    switch (g.type) {
      case "pan":
        if (!g.moved && g.tapDeselect && !cancelled) setSelected(null);
        return;
      case "move":
        if (g.moved && g.last) {
          commit(g.ckey, g.last);
        } else if (!cancelled && g.wasSelected && (g.kind === "sticky" || g.kind === "text")) {
          // Tap on an already-selected note: edit it (synchronously, so mobile keyboards open).
          const key = g.ckey;
          flushSync(() => setEditing(key));
        }
        return;
      case "resize":
        if (g.last) {
          if (g.kind === "text") {
            const h = measuredRef.current[g.ckey];
            commit(g.ckey, h ? { w: g.last.w, h: Math.round(h) } : { w: g.last.w });
          } else {
            commit(g.ckey, g.last);
          }
        }
        return;
      case "draw": {
        setDraft(null);
        if (cancelled || g.points.length === 0) return;
        if (latest.current.count >= MAX_ITEMS) {
          showToast(FULL_MESSAGE);
          return;
        }
        const stroke = normaliseStroke(g.points, penWidth);
        const pos = clampRectToBoard(stroke.x, stroke.y, stroke.w, stroke.h);
        createItem({
          kind: "stroke",
          ...pos,
          w: Math.min(stroke.w, BOARD_WIDTH),
          h: Math.min(stroke.h, BOARD_HEIGHT),
          z: latest.current.maxZ + 1,
          points: stroke.points,
          strokeWidth: penWidth,
          color: penColor,
          authorId: latest.current.meId,
        });
        return;
      }
      case "place": {
        if (cancelled || g.moved) return;
        if (g.editKey) {
          const key = g.editKey;
          flushSync(() => {
            setTool("select");
            setSelected(key);
            setEditing(key);
          });
          return;
        }
        const v = viewRef.current;
        if (!v) return;
        const bp = screenToBoard(v, g.start.x, g.start.y);
        const at = { x: clamp(bp.x, 0, BOARD_WIDTH), y: clamp(bp.y, 0, BOARD_HEIGHT) };
        const key = g.kind === "sticky" ? placeSticky(at) : placeText(at);
        flushSync(() => {
          setTool("select");
          if (key) {
            setSelected(key);
            setEditing(key);
          }
        });
        return;
      }
      default:
        return;
    }
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    const g = gestureRef.current;
    if (!g) return;
    if (g.type === "pinch" || g.type === "idle") {
      if (pointers.size === 0) {
        gestureRef.current = null;
        setActiveGesture(null);
      } else if (g.type === "pinch" && pointers.size < 2) {
        gestureRef.current = { type: "idle" };
        setActiveGesture(null);
      }
      return;
    }
    if (g.pointerId !== e.pointerId) return;
    gestureRef.current = null;
    setActiveGesture(null);
    finishGesture(g, cancelled);
  };

  // --- keyboard, paste, space-to-pan -----------------------------------------------------
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    // Space / Enter on a focused button or link must activate it, not pan / edit the board.
    if (
      (e.key === " " || e.key === "Enter") &&
      e.target instanceof Element &&
      e.target.closest("button, a[href], [role='button'], [role='menuitem'], [role='option']")
    ) {
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      if (!e.repeat) setSpaceHeld(true);
      return;
    }
    if (e.metaKey || e.ctrlKey) {
      if (e.key === "0") {
        e.preventDefault();
        fit();
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        zoomBy(ZOOM_STEP);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        zoomBy(1 / ZOOM_STEP);
      }
      return;
    }
    if (e.altKey) return;
    switch (e.key) {
      case "Delete":
      case "Backspace":
        if (selected && !editing) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      case "Escape":
        if (tool !== "select") setTool("select");
        else setSelected(null);
        return;
      case "Enter":
        if (selectedItem && (selectedItem.kind === "sticky" || selectedItem.kind === "text")) {
          e.preventDefault();
          setEditing(selectedItem.ckey);
        }
        return;
    }
    switch (e.key.toLowerCase()) {
      case "v":
        chooseTool("select");
        return;
      case "h":
        chooseTool("hand");
        return;
      case "s":
        if (full) showToast(FULL_MESSAGE);
        else chooseTool("sticky");
        return;
      case "t":
        if (full) showToast(FULL_MESSAGE);
        else chooseTool("text");
        return;
      case "p":
        if (full) showToast(FULL_MESSAGE);
        else chooseTool("pen");
        return;
      case "i":
        e.preventDefault();
        openFilePicker();
        return;
    }
  });

  const onKeyUp = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === " ") setSpaceHeld(false);
  });

  const onPaste = useEffectEvent((e: ClipboardEvent) => {
    if (isTypingTarget(document.activeElement)) return;
    const data = e.clipboardData;
    if (!data) return;
    const files = Array.from(data.files).filter((f) => f.type.startsWith("image/"));
    if (files.length) {
      e.preventDefault();
      addImages(files, null);
      return;
    }
    const text = data.getData("text/plain").trim();
    if (text) {
      e.preventDefault();
      const key = placeSticky(viewportCentre(), text.slice(0, 1000));
      if (key) {
        setSelected(key);
        setTool("select");
      }
    }
  });

  useEffect(() => {
    const down = (e: KeyboardEvent) => onKeyDown(e);
    const up = (e: KeyboardEvent) => onKeyUp(e);
    const paste = (e: ClipboardEvent) => onPaste(e);
    const blur = () => setSpaceHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("paste", paste);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("paste", paste);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // --- drag & drop -----------------------------------------------------------------------
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = full ? "none" : "copy";
    if (!dragOver) setDragOver(true);
  };
  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
  };
  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragOver(false);
    const v = viewRef.current;
    const lp = localPoint(e.clientX, e.clientY);
    const at = v ? screenToBoard(v, lp.x, lp.y) : null;
    addImages(Array.from(e.dataTransfer.files), at);
  };

  // --- render ----------------------------------------------------------------------------
  const cursor =
    activeGesture === "pan" || activeGesture === "pinch"
      ? "cursor-grabbing"
      : spaceHeld || tool === "hand"
        ? "cursor-grab"
        : tool === "pen" || tool === "sticky"
          ? "cursor-crosshair"
          : tool === "text"
            ? "cursor-text"
            : "[&_[data-item-key]]:cursor-move";

  const sheetRect = view
    ? { x: view.x, y: view.y, w: BOARD_WIDTH * view.scale, h: BOARD_HEIGHT * view.scale }
    : null;
  let dotStep = view ? 32 * view.scale : 32;
  while (dotStep < 14) dotStep *= 2;

  const selRect =
    view && selectedItem
      ? boardToScreenRect(view, {
          x: selectedItem.x,
          y: selectedItem.y,
          w: selectedItem.w,
          h: heightOf(selectedItem),
        })
      : null;

  let contextPos: { left: number; top: number } | null = null;
  if (selRect && size && selectedItem && activeGesture !== "move" && activeGesture !== "resize" && activeGesture !== "pinch") {
    const barH = 40;
    const topLimit = tool === "select" ? 64 : 112;
    let top = selRect.y - barH - 10;
    if (top < topLimit) top = selRect.y + selRect.h + 16;
    top = clamp(top, topLimit, Math.max(topLimit, size.height - barH - 60));
    const half = Math.min(140, size.width / 2);
    const left = clamp(selRect.x + selRect.w / 2, half, size.width - half);
    contextPos = { left, top };
  }

  const isEmpty = loaded && items.length === 0 && uploads.length === 0 && !draft;

  return (
    <div
      className="relative min-h-0 flex-1 overflow-hidden bg-background select-none [-webkit-touch-callout:none]"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div
        ref={elRef}
        className={`absolute inset-0 touch-none overflow-hidden ${cursor}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
        onLostPointerCapture={(e) => endPointer(e, true)}
        onMouseDown={(e) => {
          // Focus only moves where we move it (keeps an edited note focused on touch taps).
          if (!(e.target as Element).closest("textarea")) e.preventDefault();
        }}
        onDoubleClick={(e) => {
          const target = e.target as Element;
          if (target.closest("textarea") || tool !== "select") return;
          const key = target.closest("[data-item-key]")?.getAttribute("data-item-key");
          const hit = key ? items.find((i) => i.ckey === key) : undefined;
          if (!hit || (hit.kind !== "sticky" && hit.kind !== "text") || editing === hit.ckey) return;
          flushSync(() => {
            setSelected(hit.ckey);
            setEditing(hit.ckey);
          });
        }}
        onContextMenu={(e) => {
          if (!(e.target as Element).closest("textarea")) e.preventDefault();
        }}
        onScroll={(e) => {
          // Focusing a textarea can scroll an overflow-hidden ancestor; undo that.
          e.currentTarget.scrollTop = 0;
          e.currentTarget.scrollLeft = 0;
        }}
      >
        {view && sheetRect && loaded && (
          <>
            {/* Sheet surface + dot grid, drawn in screen space so it stays crisp at any zoom. */}
            <div
              className="pointer-events-none absolute rounded-md border border-border bg-surface card-shadow-lg"
              style={{
                left: sheetRect.x,
                top: sheetRect.y,
                width: sheetRect.w,
                height: sheetRect.h,
                backgroundImage:
                  "radial-gradient(circle, var(--border-strong) 1px, transparent 1.4px)",
                backgroundSize: `${dotStep}px ${dotStep}px`,
                backgroundPosition: `${-dotStep / 2}px ${-dotStep / 2}px`,
              }}
            />

            <div
              className="absolute top-0 left-0 origin-top-left"
              style={{
                width: BOARD_WIDTH,
                height: BOARD_HEIGHT,
                transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              }}
            >
              {items.map((item) => (
                <ItemView
                  key={item.ckey}
                  item={item}
                  editing={editing === item.ckey}
                  onTextChange={onTextChange}
                  onEditEnd={onEditEnd}
                  onMeasure={onMeasure}
                />
              ))}

              {uploads.map((u) => (
                <div
                  key={u.key}
                  className="absolute flex items-center justify-center rounded border border-dashed border-border-strong bg-surface-hover/80 text-muted"
                  style={{ left: u.x, top: u.y, width: u.w, height: u.h }}
                >
                  <Loader2 className="animate-spin" size={28} strokeWidth={1.5} />
                </div>
              ))}

              {draft && (
                <svg
                  width={BOARD_WIDTH}
                  height={BOARD_HEIGHT}
                  className="pointer-events-none absolute top-0 left-0 overflow-visible"
                >
                  <path
                    d={smoothPath(draft)}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ stroke: strokeColor(penColor), strokeWidth: penWidth }}
                  />
                </svg>
              )}
            </div>

            {/* Selection chrome, in screen space so it keeps a constant size at any zoom. */}
            {selRect && selectedItem && (
              <div className="pointer-events-none absolute inset-0">
                <div
                  className="absolute rounded-[3px] border-[1.5px] border-accent"
                  style={{
                    left: selRect.x - 3,
                    top: selRect.y - 3,
                    width: selRect.w + 6,
                    height: selRect.h + 6,
                  }}
                />
                {tool === "select" && editing !== selectedItem.ckey && (
                  <div
                    data-handle
                    title="Resize"
                    className="pointer-events-auto absolute flex size-6 cursor-nwse-resize items-center justify-center"
                    style={{ left: selRect.x + selRect.w + 3 - 12, top: selRect.y + selRect.h + 3 - 12 }}
                  >
                    <span className="size-[10px] rounded-[2px] border-[1.5px] border-accent bg-surface" />
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {!loaded && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted">
            <Loader2 className="animate-spin" size={18} />
          </div>
        )}

        {isEmpty && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-8">
            <div className="flex animate-fade-up flex-col items-center gap-2 text-center">
              <ImagePlus size={20} className="text-muted-strong" strokeWidth={1.5} />
              <p className="max-w-64 text-[13px] text-muted-strong">
                Paste a screenshot, drop a photo, or press S for a sticky
              </p>
            </div>
          </div>
        )}
      </div>

      <Toolbar
        tool={tool}
        onTool={chooseTool}
        full={full}
        onImage={openFilePicker}
        penColor={penColor}
        onPenColor={setPenColor}
        penWidth={penWidth}
        onPenWidth={setPenWidth}
        stickyColor={stickyColor}
        onStickyColor={setStickyColor}
      />

      {selectedItem && contextPos && (
        <ContextBar
          key={selectedItem.ckey}
          item={selectedItem}
          left={contextPos.left}
          top={contextPos.top}
          onColor={(color) => {
            commit(selectedItem.ckey, { color });
            if (selectedItem.kind === "sticky") setStickyColor(color as StickyColor);
            if (selectedItem.kind === "stroke") setPenColor(color as StrokeColor);
          }}
          onFontSize={(fontSize) => commit(selectedItem.ckey, { fontSize })}
          onFront={bringToFront}
          onDelete={deleteSelected}
        />
      )}

      {view && (
        <ZoomControls
          scale={view.scale}
          onZoomIn={() => zoomBy(ZOOM_STEP)}
          onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
          onReset={() => zoomTo(1)}
          onFit={fit}
        />
      )}

      {loaded && <CapacityChip count={count} />}

      {toast && (
        <div className="pointer-events-none absolute inset-x-0 bottom-16 z-40 flex justify-center px-4">
          <div className="animate-fade-up rounded-lg bg-foreground px-3 py-2 text-[12px] font-medium text-background card-shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {dragOver && (
        <div className="pointer-events-none absolute inset-2 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-accent bg-accent-soft/40">
          <span className="rounded-lg bg-surface-raised px-3 py-1.5 text-[13px] font-medium text-accent card-shadow">
            {full ? FULL_MESSAGE : "Drop images to add them to the board"}
          </span>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          addImages(files, null);
        }}
      />
    </div>
  );
}
