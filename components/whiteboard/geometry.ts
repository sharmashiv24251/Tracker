import { BOARD_HEIGHT, BOARD_WIDTH, MAX_STROKE_POINTS, clamp } from "@/lib/whiteboard";

/** Screen = board * scale + (x, y), in pixels relative to the viewport element. */
export type View = { x: number; y: number; scale: number };
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };

export const MAX_SCALE = 2;

/** Breathing room around the sheet when it is fitted to the viewport. */
function fitMargin(size: Size): number {
  return size.width < 640 ? 12 : 32;
}

/** How far the sheet may be dragged past an edge of the viewport. */
const PAN_SLACK = 48;

export function fitView(size: Size): View {
  const m = fitMargin(size);
  const scale = Math.max(
    0.01,
    Math.min(MAX_SCALE, (size.width - 2 * m) / BOARD_WIDTH, (size.height - 2 * m) / BOARD_HEIGHT),
  );
  return {
    scale,
    x: (size.width - BOARD_WIDTH * scale) / 2,
    y: (size.height - BOARD_HEIGHT * scale) / 2,
  };
}

/**
 * A view that frames `content` (board rect) with comfortable padding, zoom clamped to
 * [fit whole board, 100%]. Falls back to the whole board when there is no content.
 */
export function frameView(size: Size, content: Rect | null): View {
  const whole = fitView(size);
  if (!content) return whole;
  const pad = 80;
  const m = fitMargin(size);
  const chrome = 56; // floating toolbar / controls
  const w = content.w + pad * 2;
  const h = content.h + pad * 2;
  const scale = clamp(
    Math.min((size.width - 2 * m) / w, (size.height - 2 * m - 2 * chrome) / h),
    whole.scale,
    1,
  );
  const cx = content.x + content.w / 2;
  const cy = content.y + content.h / 2;
  return clampView(
    { scale, x: size.width / 2 - cx * scale, y: size.height / 2 - cy * scale },
    size,
  );
}

export function minScale(size: Size): number {
  return fitView(size).scale;
}

function clampAxis(offset: number, viewLen: number, sheetLen: number): number {
  const a = PAN_SLACK;
  const b = viewLen - sheetLen - PAN_SLACK;
  return clamp(offset, Math.min(a, b), Math.max(a, b));
}

/** Clamps zoom to [fit, MAX_SCALE] and pan so the sheet can never be lost. */
export function clampView(v: View, size: Size): View {
  const scale = clamp(v.scale, minScale(size), MAX_SCALE);
  return {
    scale,
    x: clampAxis(v.x, size.width, BOARD_WIDTH * scale),
    y: clampAxis(v.y, size.height, BOARD_HEIGHT * scale),
  };
}

/** Zoom to `scale` keeping the board point under (px, py) fixed on screen. */
export function zoomAt(v: View, px: number, py: number, scale: number): View {
  const bx = (px - v.x) / v.scale;
  const by = (py - v.y) / v.scale;
  return { scale, x: px - bx * scale, y: py - by * scale };
}

export function screenToBoard(v: View, px: number, py: number): Point {
  return { x: (px - v.x) / v.scale, y: (py - v.y) / v.scale };
}

export function boardToScreenRect(v: View, r: Rect): Rect {
  return { x: r.x * v.scale + v.x, y: r.y * v.scale + v.y, w: r.w * v.scale, h: r.h * v.scale };
}

/** Clamp a rect's position so it stays inside the sheet. */
export function clampRectToBoard(x: number, y: number, w: number, h: number): Point {
  return {
    x: clamp(x, 0, Math.max(0, BOARD_WIDTH - w)),
    y: clamp(y, 0, Math.max(0, BOARD_HEIGHT - h)),
  };
}

// ---------------------------------------------------------------------------
// Strokes
// ---------------------------------------------------------------------------

function perpendicularDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / len;
}

/** Ramer–Douglas–Peucker, iterative. */
function rdp(points: Point[], epsilon: number): Point[] {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const d = perpendicularDistance(points[i], points[start], points[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > epsilon) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Simplifies a raw stroke so it holds at most MAX_STROKE_POINTS points. */
export function simplifyStroke(points: Point[]): Point[] {
  let epsilon = 0.6;
  let out = rdp(points, epsilon);
  while (out.length > MAX_STROKE_POINTS && epsilon < 64) {
    epsilon *= 1.6;
    out = rdp(points, epsilon);
  }
  if (out.length > MAX_STROKE_POINTS) {
    const step = out.length / MAX_STROKE_POINTS;
    const sampled: Point[] = [];
    for (let i = 0; i < MAX_STROKE_POINTS - 1; i++) sampled.push(out[Math.floor(i * step)]);
    sampled.push(out[out.length - 1]);
    out = sampled;
  }
  return out;
}

/**
 * Turns absolute board points into a stroke item: a bbox padded by half the stroke width,
 * with points normalised to 0..1 inside it (flattened [x0, y0, x1, y1, …]).
 */
export function normaliseStroke(
  raw: Point[],
  strokeWidth: number,
): { x: number; y: number; w: number; h: number; points: number[] } {
  const pts = simplifyStroke(raw);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const pad = strokeWidth / 2 + 2;
  const x = minX - pad;
  const y = minY - pad;
  const w = maxX - minX + pad * 2;
  const h = maxY - minY + pad * 2;
  const points: number[] = [];
  for (const p of pts) {
    points.push(round4((p.x - x) / w), round4((p.y - y) / h));
  }
  return { x: round1(x), y: round1(y), w: round1(w), h: round1(h), points };
}

function round4(n: number) {
  return Math.round(n * 10000) / 10000;
}
function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Smooth SVG path through points (quadratic curves through midpoints). */
export function smoothPath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const p = points[0];
    return `M${p.x} ${p.y}L${p.x + 0.01} ${p.y}`;
  }
  if (points.length === 2) {
    return `M${points[0].x} ${points[0].y}L${points[1].x} ${points[1].y}`;
  }
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const n = points[i + 1];
    d += `Q${p.x} ${p.y} ${(p.x + n.x) / 2} ${(p.y + n.y) / 2}`;
  }
  const last = points[points.length - 1];
  d += `L${last.x} ${last.y}`;
  return d;
}

/** Path for a stored stroke drawn into a w×h box. */
export function strokePath(flat: number[], w: number, h: number): string {
  const pts: Point[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push({ x: flat[i] * w, y: flat[i + 1] * h });
  return smoothPath(pts);
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

/** Sticky font size that shrinks as the text grows so it keeps fitting the note. */
export function stickyFontSize(text: string, w: number, h: number): number {
  const lines = text.split("\n");
  const chars = text.length + (lines.length - 1) * 8;
  const area = Math.max(1, (w - 28) * (h - 36));
  // Grow to fill the note for short text, shrink for long text.
  let fit = Math.sqrt(area / (Math.max(chars, 1) * 0.78));
  // A single long word must still fit across the note.
  const longestWord = text.split(/\s+/).reduce((m, word) => Math.max(m, word.length), 0);
  if (longestWord > 0) fit = Math.min(fit, (w - 28) / (longestWord * 0.62));
  const max = clamp(Math.min(w, h) / 5.5, 16, 72);
  return Math.round(clamp(fit, 11, max));
}

export function initialsOf(name: string | null | undefined): string {
  if (!name) return "";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
