// Channels: where a project's content goes out ("Instagram", "X content", "Ads"…). Content
// to-dos and references can be filed under a project's channel.
import { v } from "convex/values";
import { mutation } from "./_generated/server";

const BATCH = 1000;
const MAX_NAME = 80;

function cleanName(name: string): string {
  const t = name.trim().slice(0, MAX_NAME);
  if (!t) throw new Error("Channel name is required");
  return t;
}

export const create = mutation({
  args: { projectId: v.id("projects"), name: v.string() },
  returns: v.id("channels"),
  handler: async (ctx, args) => {
    if (!(await ctx.db.get("projects", args.projectId))) throw new Error("Project not found");
    return await ctx.db.insert("channels", { projectId: args.projectId, name: cleanName(args.name) });
  },
});

export const rename = mutation({
  args: { id: v.id("channels"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await ctx.db.get("channels", args.id))) throw new Error("Channel not found");
    await ctx.db.patch("channels", args.id, { name: cleanName(args.name) });
    return null;
  },
});

/** Deletes the channel; what was filed under it stays in the project. */
export const remove = mutation({
  args: { id: v.id("channels") },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (!(await ctx.db.get("channels", args.id))) return null;
    const refs = await ctx.db
      .query("references")
      .withIndex("by_channelId", (q) => q.eq("channelId", args.id))
      .take(BATCH);
    for (const ref of refs) await ctx.db.patch("references", ref._id, { channelId: undefined });
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_channelId", (q) => q.eq("channelId", args.id))
      .take(BATCH);
    for (const task of tasks) await ctx.db.patch("tasks", task._id, { channelId: undefined });
    // LEGACY: unlink the campaign project that mapped to it.
    for (const cp of await ctx.db.query("campaignProjects").take(BATCH)) {
      if (cp.channelId === args.id) await ctx.db.patch("campaignProjects", cp._id, { channelId: undefined });
    }
    await ctx.db.delete("channels", args.id);
    return null;
  },
});
