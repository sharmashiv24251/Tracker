import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { PersonSummary, personSummary } from "./helpers";

const LIST_LIMIT = 50;
const UNREAD_CAP = 99;

type Target =
  | { kind: "reference"; id: Id<"references">; title: string }
  | { kind: "task"; id: Id<"tasks">; title: string; space: "coding" | "content" };

function referenceTitle(ref: Doc<"references">): string {
  if (ref.title) return ref.title;
  if (ref.url) {
    try {
      return new URL(ref.url).hostname.replace(/^www\./, "");
    } catch {
      return ref.url;
    }
  }
  return ref.kind === "video" ? "Video" : "Image";
}

export const list = query({
  args: { recipientId: v.id("people") },
  handler: async (ctx, args) => {
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_recipientId", (q) => q.eq("recipientId", args.recipientId))
      .order("desc")
      .take(LIST_LIMIT);
    const actors = new Map<Id<"people">, PersonSummary | null>();
    const result: {
      _id: Id<"notifications">;
      _creationTime: number;
      kind: Doc<"notifications">["kind"];
      read: boolean;
      excerpt: string;
      actor: PersonSummary | null;
      target: Target | null;
    }[] = [];
    for (const n of notifications) {
      if (!actors.has(n.actorId)) {
        actors.set(n.actorId, personSummary(await ctx.db.get("people", n.actorId)));
      }
      let target: Target | null = null;
      if (n.referenceId) {
        const ref = await ctx.db.get("references", n.referenceId);
        if (ref) target = { kind: "reference", id: ref._id, title: referenceTitle(ref) };
      } else if (n.taskId) {
        const task = await ctx.db.get("tasks", n.taskId);
        if (task) {
          target = { kind: "task", id: task._id, title: task.title, space: task.space ?? "coding" };
        }
      }
      result.push({
        _id: n._id,
        _creationTime: n._creationTime,
        kind: n.kind,
        read: n.read,
        excerpt: n.excerpt,
        actor: actors.get(n.actorId) ?? null,
        target,
      });
    }
    return result;
  },
});

export const unreadCount = query({
  args: { recipientId: v.id("people") },
  handler: async (ctx, args) => {
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_recipientId_and_read", (q) =>
        q.eq("recipientId", args.recipientId).eq("read", false),
      )
      .take(UNREAD_CAP);
    return unread.length;
  },
});

export const markRead = mutation({
  args: { id: v.id("notifications") },
  handler: async (ctx, args) => {
    const n = await ctx.db.get("notifications", args.id);
    if (!n || n.read) return null;
    await ctx.db.patch("notifications", args.id, { read: true });
    return null;
  },
});

export const markAllRead = mutation({
  args: { recipientId: v.id("people") },
  handler: async (ctx, args) => {
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_recipientId_and_read", (q) =>
        q.eq("recipientId", args.recipientId).eq("read", false),
      )
      .take(500);
    for (const n of unread) {
      await ctx.db.patch("notifications", n._id, { read: true });
    }
    return null;
  },
});
