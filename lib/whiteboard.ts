// Shared whiteboard constants (frontend + Convex). No DOM, no `@/` imports.

/** Board size in board coordinates. The board is finite on purpose. */
export const BOARD_WIDTH = 2400;
export const BOARD_HEIGHT = 1500;

/** Maximum number of items on the board. */
export const MAX_ITEMS = 120;

/** Maximum points per freehand stroke (pairs, i.e. the flattened array holds 2× this). */
export const MAX_STROKE_POINTS = 600;

export type StickyColor = "yellow" | "pink" | "blue" | "green" | "purple" | "orange";

/** Stickies stay light paper with dark ink in both themes. */
export const STICKY_COLORS: Record<StickyColor, { bg: string; text: string }> = {
  yellow: { bg: "#fff3a3", text: "#3d3300" },
  pink: { bg: "#ffd1e3", text: "#4a1029" },
  blue: { bg: "#cfe5ff", text: "#0c2a4d" },
  green: { bg: "#cdf2d6", text: "#0f3b1d" },
  purple: { bg: "#e4d7ff", text: "#2b1659" },
  orange: { bg: "#ffdcbf", text: "#4a2300" },
};

export const STICKY_COLOR_KEYS = Object.keys(STICKY_COLORS) as StickyColor[];
export const DEFAULT_STICKY_COLOR: StickyColor = "yellow";

export type StrokeColor = "ink" | "red" | "blue" | "green" | "amber";

/** `ink` follows the theme's foreground colour. */
export const STROKE_COLORS: Record<StrokeColor, string> = {
  ink: "var(--foreground)",
  red: "#e5484d",
  blue: "#3b82f6",
  green: "#1a9e6f",
  amber: "#d97706",
};

export const STROKE_COLOR_KEYS = Object.keys(STROKE_COLORS) as StrokeColor[];
export const DEFAULT_STROKE_COLOR: StrokeColor = "ink";

/** Three pen widths, in board units. */
export const STROKE_WIDTHS = [3, 6, 12] as const;

/** Minimum item size in board units. */
export const MIN_ITEM_SIZE = 24;

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
