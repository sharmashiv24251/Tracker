import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

export type ServerItem = FunctionReturnType<typeof api.whiteboard.list>[number];
export type ItemKind = ServerItem["kind"];

/**
 * An item as rendered. `ckey` is a stable client key: for an item this client just created it
 * stays the optimistic temp id even after the server id arrives, so nothing remounts.
 */
export type BoardItem = ServerItem & { ckey: string };

/** Fields that can be overridden locally while dragging / resizing / typing. */
export type ItemPatch = Partial<
  Pick<ServerItem, "x" | "y" | "w" | "h" | "z" | "text" | "color" | "fontSize">
>;

export type Tool = "select" | "hand" | "sticky" | "text" | "pen";

export const TEXT_SIZES = [
  { label: "S", value: 18 },
  { label: "M", value: 24 },
  { label: "L", value: 36 },
  { label: "XL", value: 56 },
] as const;

export const DEFAULT_TEXT_SIZE = 24;
export const STICKY_SIZE = 200;
export const TEXT_WIDTH = 280;
export const IMAGE_WIDTH = 360;
export const IMAGE_MAX_HEIGHT = 480;
export const MAX_TEXT_LENGTH = 4000;
