import { v } from "convex/values";
import { MutationCtx, mutation, query } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";

export const CAMPAIGN_PALETTE = [
  "#e5484d",
  "#5c6ce0",
  "#1a9e6f",
  "#c8760a",
  "#a855f7",
  "#0891b2",
  "#d6409f",
  "#65a30d",
];

const BATCH = 1000;

export const list = query({
  args: {},
  handler: async (ctx) => {
    const campaigns = await ctx.db
      .query("campaigns")
      .withIndex("by_name")
      .order("asc")
      .take(200);
    const result: (Doc<"campaigns"> & { projects: Doc<"campaignProjects">[] })[] = [];
    for (const campaign of campaigns) {
      const projects = await ctx.db
        .query("campaignProjects")
        .withIndex("by_campaignId", (q) => q.eq("campaignId", campaign._id))
        .order("asc")
        .take(200);
      result.push({ ...campaign, projects });
    }
    return result;
  },
});

export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Campaign name is required");
    const count = (await ctx.db.query("campaigns").take(BATCH)).length;
    const color = CAMPAIGN_PALETTE[count % CAMPAIGN_PALETTE.length];
    return await ctx.db.insert("campaigns", { name, color });
  },
});

export const update = mutation({
  args: {
    id: v.id("campaigns"),
    name: v.optional(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get("campaigns", args.id);
    if (!existing) throw new Error("Campaign not found");
    const patch: Partial<{ name: string; color: string }> = {};
    if (args.name !== undefined) {
      const name = args.name.trim();
      if (!name) throw new Error("Campaign name is required");
      patch.name = name;
    }
    if (args.color !== undefined) {
      const color = args.color.trim();
      if (!color) throw new Error("Colour is required");
      patch.color = color;
    }
    await ctx.db.patch("campaigns", args.id, patch);
    return null;
  },
});

/** Unsorts every reference and task that points at the campaign. */
async function unsortCampaignItems(ctx: MutationCtx, campaignId: Id<"campaigns">) {
  const references = await ctx.db
    .query("references")
    .withIndex("by_campaignId", (q) => q.eq("campaignId", campaignId))
    .take(BATCH);
  for (const ref of references) {
    await ctx.db.patch("references", ref._id, {
      campaignId: undefined,
      campaignProjectId: undefined,
    });
  }
  const tasks = await ctx.db
    .query("tasks")
    .withIndex("by_campaignId", (q) => q.eq("campaignId", campaignId))
    .take(BATCH);
  for (const task of tasks) {
    await ctx.db.patch("tasks", task._id, {
      campaignId: undefined,
      campaignProjectId: undefined,
    });
  }
}

/** Clears the project (but keeps the campaign) on references and tasks. */
async function clearProjectItems(ctx: MutationCtx, projectId: Id<"campaignProjects">) {
  const references = await ctx.db
    .query("references")
    .withIndex("by_campaignProjectId", (q) => q.eq("campaignProjectId", projectId))
    .take(BATCH);
  for (const ref of references) {
    await ctx.db.patch("references", ref._id, { campaignProjectId: undefined });
  }
  const tasks = await ctx.db
    .query("tasks")
    .withIndex("by_campaignProjectId", (q) => q.eq("campaignProjectId", projectId))
    .take(BATCH);
  for (const task of tasks) {
    await ctx.db.patch("tasks", task._id, { campaignProjectId: undefined });
  }
}

export const remove = mutation({
  args: { id: v.id("campaigns") },
  handler: async (ctx, args) => {
    const campaign = await ctx.db.get("campaigns", args.id);
    if (!campaign) return null;
    const projects = await ctx.db
      .query("campaignProjects")
      .withIndex("by_campaignId", (q) => q.eq("campaignId", args.id))
      .take(BATCH);
    for (const project of projects) {
      await ctx.db.delete("campaignProjects", project._id);
    }
    await unsortCampaignItems(ctx, args.id);
    await ctx.db.delete("campaigns", args.id);
    return null;
  },
});

export const createProject = mutation({
  args: { campaignId: v.id("campaigns"), name: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Project name is required");
    const campaign = await ctx.db.get("campaigns", args.campaignId);
    if (!campaign) throw new Error("Campaign not found");
    return await ctx.db.insert("campaignProjects", { campaignId: args.campaignId, name });
  },
});

export const updateProject = mutation({
  args: { id: v.id("campaignProjects"), name: v.string() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Project name is required");
    const existing = await ctx.db.get("campaignProjects", args.id);
    if (!existing) throw new Error("Project not found");
    await ctx.db.patch("campaignProjects", args.id, { name });
    return null;
  },
});

export const removeProject = mutation({
  args: { id: v.id("campaignProjects") },
  handler: async (ctx, args) => {
    const project = await ctx.db.get("campaignProjects", args.id);
    if (!project) return null;
    await clearProjectItems(ctx, args.id);
    await ctx.db.delete("campaignProjects", args.id);
    return null;
  },
});
