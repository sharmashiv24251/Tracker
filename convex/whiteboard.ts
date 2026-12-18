import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { fileRef, whiteboardKind } from "./schema";
import { assertFilesExist, deleteFiles, resolveFile } from "./fileRefs";
import { BOARD_HEIGHT, BOARD_WIDTH, MAX_ITEMS, MAX_STROKE_POINTS } from "../lib/whiteboard";

const MAX_TEXT = 4000;

function finite(n: number, name: string): number {
  if (!Number.isFinite(n)) throw new Error(`Invalid ${name}`);
  return n;
}

function clampBox(box: { x: number; y: number; w: number; h: number }) {
  const w = Math.min(BOARD_WIDTH, Math.max(1, finite(box.w, "width")));
  const h = Math.min(BOARD_HEIGHT, Math.max(1, finite(box.h, "height")));
  const x = Math.min(BOARD_WIDTH - w, Math.max(0, finite(box.x, "x")));
  const y = Math.min(BOARD_HEIGHT - h, Math.max(0, finite(box.y, "y")));
  return { x, y, w, h };
}

function checkPoints(points: number[] | undefined): number[] | undefined {
  if (points === undefined) return undefined;
  if (points.length % 2 !== 0) throw new Error("Stroke points must be x,y pairs");
  if (points.length > MAX_STROKE_POINTS * 2) throw new Error("Stroke has too many points");
  for (const p of points) finite(p, "point");
  return points;
}

function checkText(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  if (text.length > MAX_TEXT) throw new Error("Text is too long");
  return text;
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const items = await ctx.db.query("whiteboardItems").take(MAX_ITEMS);
    const names = new Map<Id<"people">, string | null>();
    const result = [];
    for (const item of items) {
      let authorName: string | null = null;
      if (item.authorId) {
        if (!names.has(item.authorId)) {
          const person = await ctx.db.get("people", item.authorId);
          names.set(item.authorId, person?.name ?? null);
        }
        authorName = names.get(item.authorId) ?? null;
      }
      const file = item.storageId ? await resolveFile(ctx, item.storageId) : null;
      result.push({
        ...item,
        // `url` is the original; the board draws `previewUrl` (small copy when there is one).
        url: file?.url ?? null,
        previewUrl: file?.previewUrl ?? null,
        authorName,
      });
    }
    return result;
  },
});

export const create = mutation({
  args: {
    kind: whiteboardKind,
    x: v.number(),
    y: v.number(),
    w: v.number(),
    h: v.number(),
    z: v.number(),
    text: v.optional(v.string()),
    color: v.optional(v.string()),
    fontSize: v.optional(v.number()),
    storageId: v.optional(fileRef),
    points: v.optional(v.array(v.number())),
    strokeWidth: v.optional(v.number()),
    authorId: v.optional(v.id("people")),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("whiteboardItems").take(MAX_ITEMS);
    if (existing.length >= MAX_ITEMS) throw new Error("Board is full");
    if (args.kind === "image" && !args.storageId) throw new Error("An image is required");
    if (args.storageId) await assertFilesExist(ctx, [args.storageId], "Image not found");
    if (args.kind === "stroke" && (!args.points || args.points.length < 2)) {
      throw new Error("A stroke needs points");
    }
    if (args.authorId && !(await ctx.db.get("people", args.authorId))) {
      throw new Error("Person not found");
    }
    return await ctx.db.insert("whiteboardItems", {
      kind: args.kind,
      ...clampBox(args),
      z: finite(args.z, "z"),
      text: checkText(args.text),
      color: args.color,
      fontSize: args.fontSize,
      storageId: args.storageId,
      points: checkPoints(args.points),
      strokeWidth: args.strokeWidth,
      authorId: args.authorId,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("whiteboardItems"),
    x: v.optional(v.number()),
    y: v.optional(v.number()),
    w: v.optional(v.number()),
    h: v.optional(v.number()),
    z: v.optional(v.number()),
    text: v.optional(v.string()),
    color: v.optional(v.string()),
    fontSize: v.optional(v.number()),
    points: v.optional(v.array(v.number())),
  },
  handler: async (ctx, args) => {
    const item = await ctx.db.get("whiteboardItems", args.id);
    // The item may have been deleted by someone else meanwhile; ignore quietly.
    if (!item) return null;
    const box = clampBox({
      x: args.x ?? item.x,
      y: args.y ?? item.y,
      w: args.w ?? item.w,
      h: args.h ?? item.h,
    });
    await ctx.db.patch("whiteboardItems", args.id, {
      ...box,
      ...(args.z !== undefined ? { z: finite(args.z, "z") } : {}),
      ...(args.text !== undefined ? { text: checkText(args.text) } : {}),
      ...(args.color !== undefined ? { color: args.color } : {}),
      ...(args.fontSize !== undefined ? { fontSize: args.fontSize } : {}),
      ...(args.points !== undefined ? { points: checkPoints(args.points) } : {}),
    });
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("whiteboardItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get("whiteboardItems", args.id);
    if (!item) return null;
    await deleteFiles(ctx, [item.storageId]);
    await ctx.db.delete("whiteboardItems", args.id);
    return null;
  },
});
