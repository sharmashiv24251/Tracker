import { v } from "convex/values";
import { QueryCtx, mutation, query } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { fileRef, spaceValidator, taskStatus } from "./schema";
import { FileRef, assertFilesExist, deleteFiles, resolveFile, resolveFiles } from "./fileRefs";
import {
  campaignResolver,
  deleteCommentsFor,
  placementResolver,
  projectFromLegacy,
  resolvePeople,
  resolvePlacement,
  resolveProjectPlacement,
} from "./helpers";

type Space = "coding" | "content";

const LIST_LIMIT = 1000;

/** Tasks of a space. Tasks without `space` are coding (before and after the backfill). */
async function tasksInSpace(ctx: QueryCtx, space: Space): Promise<Doc<"tasks">[]> {
  if (space === "content") {
    return await ctx.db
      .query("tasks")
      .withIndex("by_space", (q) => q.eq("space", "content"))
      .take(LIST_LIMIT);
  }
  const legacy = await ctx.db
    .query("tasks")
    .withIndex("by_space", (q) => q.eq("space", undefined))
    .take(LIST_LIMIT);
  const coding = await ctx.db
    .query("tasks")
    .withIndex("by_space", (q) => q.eq("space", "coding"))
    .take(LIST_LIMIT);
  return [...legacy, ...coding].sort((a, b) => a._creationTime - b._creationTime);
}

export const list = query({
  args: { space: v.optional(spaceValidator) },
  handler: async (ctx, args) => {
    const tasks = await tasksInSpace(ctx, args.space ?? "coding");

    const projects = new Map<Id<"projects">, Doc<"projects">>();
    for (const id of new Set(tasks.map((t) => t.projectId))) {
      if (!id) continue;
      const project = await ctx.db.get("projects", id);
      if (project) projects.set(id, project);
    }

    const people = await resolvePeople(
      ctx,
      tasks.map((t) => t.assigneeId).filter((id): id is Id<"people"> => id !== undefined),
    );
    const resolveCampaign = campaignResolver(ctx);
    const resolveChannel = placementResolver(ctx);

    const result = [];
    for (const task of tasks) {
      const subtasks = await ctx.db
        .query("subtasks")
        .withIndex("by_task", (q) => q.eq("taskId", task._id))
        .take(200);
      // Cards show the small display copy of the first photo.
      const coverUrl = task.attachmentIds?.[0]
        ? (await resolveFile(ctx, task.attachmentIds[0])).previewUrl
        : null;
      // `campaign` / `campaignProject`: LEGACY, for the previously deployed frontend.
      const { campaign, campaignProject } = await resolveCampaign(task);
      const { channel } = await resolveChannel(task);
      result.push({
        ...task,
        project: task.projectId ? (projects.get(task.projectId) ?? null) : null,
        channel,
        assignee: task.assigneeId ? (people.get(task.assigneeId) ?? null) : null,
        subtaskTotal: subtasks.length,
        subtaskDone: subtasks.filter((s) => s.done).length,
        attachmentCount: task.attachmentIds?.length ?? 0,
        coverUrl,
        campaign,
        campaignProject,
      });
    }
    return result;
  },
});

export const get = query({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    const task = await ctx.db.get("tasks", args.id);
    if (!task) return null;
    const project = task.projectId ? await ctx.db.get("projects", task.projectId) : null;
    const subtasksRaw = await ctx.db
      .query("subtasks")
      .withIndex("by_task", (q) => q.eq("taskId", task._id))
      .order("asc")
      .take(500);

    const people = await resolvePeople(
      ctx,
      [task.assigneeId, ...subtasksRaw.map((s) => s.assigneeId)].filter(
        (id): id is Id<"people"> => id !== undefined,
      ),
    );

    const assignee = task.assigneeId ? (people.get(task.assigneeId) ?? null) : null;
    const subtasks = subtasksRaw.map((s) => ({
      ...s,
      assignee: s.assigneeId ? (people.get(s.assigneeId) ?? null) : null,
    }));
    const attachments = await resolveFiles(ctx, task.attachmentIds);
    const { campaign, campaignProject } = await campaignResolver(ctx)(task);
    const { channel } = await placementResolver(ctx)(task);
    return {
      ...task,
      project,
      channel,
      assignee,
      subtasks,
      attachments,
      campaign,
      campaignProject,
    };
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    status: taskStatus,
    projectId: v.optional(v.id("projects")),
    assigneeId: v.optional(v.id("people")),
    attachmentIds: v.optional(v.array(fileRef)),
    space: v.optional(spaceValidator),
    channelId: v.optional(v.id("channels")),
    // LEGACY placement, from the previously deployed frontend; mapped to project / channel.
    campaignId: v.optional(v.id("campaigns")),
    campaignProjectId: v.optional(v.id("campaignProjects")),
    createdById: v.optional(v.id("people")),
  },
  handler: async (ctx, args) => {
    // A photo alone is a valid task ("update this one"): the title may then be empty.
    const title = args.title.trim();
    if (!title && (args.attachmentIds?.length ?? 0) === 0) {
      throw new Error("A task needs a title or a photo");
    }
    const space: Space = args.space ?? "coding";
    await assertFilesExist(ctx, args.attachmentIds);

    if (args.createdById && !(await ctx.db.get("people", args.createdById))) {
      throw new Error("Person not found");
    }

    if (space === "coding") {
      if (!args.projectId) throw new Error("Project is required");
      const project = await ctx.db.get("projects", args.projectId);
      if (!project) throw new Error("Project not found");
      return await ctx.db.insert("tasks", {
        title,
        description: args.description?.trim() || undefined,
        status: args.status,
        projectId: args.projectId,
        assigneeId: args.assigneeId,
        attachmentIds: args.attachmentIds,
        space: "coding",
        createdById: args.createdById,
      });
    }

    const legacy = await resolvePlacement(
      ctx,
      { campaignId: undefined, campaignProjectId: undefined },
      { campaignId: args.campaignId, campaignProjectId: args.campaignProjectId },
    );
    const placement =
      args.campaignId || args.campaignProjectId
        ? await projectFromLegacy(ctx, legacy.campaignId, legacy.campaignProjectId)
        : await resolveProjectPlacement(
            ctx,
            { projectId: undefined, channelId: undefined },
            { projectId: args.projectId, channelId: args.channelId },
          );
    return await ctx.db.insert("tasks", {
      title,
      description: args.description?.trim() || undefined,
      status: args.status,
      assigneeId: args.assigneeId,
      attachmentIds: args.attachmentIds,
      space: "content",
      projectId: placement.projectId,
      channelId: placement.channelId,
      campaignId: legacy.campaignId,
      campaignProjectId: legacy.campaignProjectId,
      createdById: args.createdById,
    });
  },
});

type TaskPatch = Partial<{
  title: string;
  description: string | undefined;
  status: Doc<"tasks">["status"];
  projectId: Id<"projects"> | undefined;
  channelId: Id<"channels"> | undefined;
  assigneeId: Id<"people"> | undefined;
  attachmentIds: FileRef[];
  campaignId: Id<"campaigns"> | undefined;
  campaignProjectId: Id<"campaignProjects"> | undefined;
}>;

export const update = mutation({
  args: {
    id: v.id("tasks"),
    title: v.optional(v.string()),
    description: v.optional(v.union(v.string(), v.null())),
    status: v.optional(taskStatus),
    // Software tasks always keep a project; content to-dos can be unsorted (`null`).
    projectId: v.optional(v.union(v.id("projects"), v.null())),
    channelId: v.optional(v.union(v.id("channels"), v.null())),
    assigneeId: v.optional(v.union(v.id("people"), v.null())),
    attachmentIds: v.optional(v.array(fileRef)),
    // LEGACY placement (previously deployed frontend).
    campaignId: v.optional(v.union(v.id("campaigns"), v.null())),
    campaignProjectId: v.optional(v.union(v.id("campaignProjects"), v.null())),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get("tasks", args.id);
    if (!existing) throw new Error("Task not found");
    const space: Space = existing.space ?? "coding";

    const patch: TaskPatch = {};
    // An untitled task must keep at least one photo (and a photo-only task keeps its title
    // optional), judged on the state after this call.
    const nextTitle = args.title !== undefined ? args.title.trim() : existing.title.trim();
    const nextAttachmentCount = (args.attachmentIds ?? existing.attachmentIds ?? []).length;
    if (!nextTitle && nextAttachmentCount === 0) {
      throw new Error(
        args.title !== undefined
          ? "A task needs a title or a photo"
          : "Add a title before removing the last photo",
      );
    }
    if (args.title !== undefined) patch.title = nextTitle;
    if (args.description !== undefined) {
      patch.description =
        args.description === null ? undefined : args.description.trim() || undefined;
    }
    if (args.status !== undefined) patch.status = args.status;
    if (space === "coding") {
      if (args.channelId || args.campaignId || args.campaignProjectId) {
        throw new Error("Software tasks are filed by project only");
      }
      if (args.projectId === null) throw new Error("A software task needs a project");
      if (args.projectId !== undefined) {
        if (!(await ctx.db.get("projects", args.projectId))) throw new Error("Project not found");
        patch.projectId = args.projectId;
      }
    } else if (args.campaignId !== undefined || args.campaignProjectId !== undefined) {
      const legacy = await resolvePlacement(
        ctx,
        { campaignId: existing.campaignId, campaignProjectId: existing.campaignProjectId },
        { campaignId: args.campaignId, campaignProjectId: args.campaignProjectId },
      );
      patch.campaignId = legacy.campaignId;
      patch.campaignProjectId = legacy.campaignProjectId;
      const placement = await projectFromLegacy(ctx, legacy.campaignId, legacy.campaignProjectId);
      patch.projectId = placement.projectId;
      patch.channelId = placement.channelId;
    } else if (args.projectId !== undefined || args.channelId !== undefined) {
      const placement = await resolveProjectPlacement(
        ctx,
        { projectId: existing.projectId, channelId: existing.channelId },
        { projectId: args.projectId, channelId: args.channelId },
      );
      patch.projectId = placement.projectId;
      patch.channelId = placement.channelId;
    }
    if (args.assigneeId !== undefined) {
      patch.assigneeId = args.assigneeId === null ? undefined : args.assigneeId;
    }
    if (args.attachmentIds !== undefined) {
      const previous = new Set<string>(existing.attachmentIds ?? []);
      await assertFilesExist(
        ctx,
        args.attachmentIds.filter((id) => !previous.has(id)),
      );
      patch.attachmentIds = args.attachmentIds;
      const kept = new Set<string>(args.attachmentIds);
      await deleteFiles(
        ctx,
        (existing.attachmentIds ?? []).filter((id) => !kept.has(id)),
      );
    }

    await ctx.db.patch("tasks", args.id, patch);
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("tasks") },
  handler: async (ctx, args) => {
    const task = await ctx.db.get("tasks", args.id);
    if (!task) return null;
    const subtasks = await ctx.db
      .query("subtasks")
      .withIndex("by_task", (q) => q.eq("taskId", args.id))
      .take(1000);
    for (const subtask of subtasks) {
      await ctx.db.delete("subtasks", subtask._id);
    }
    await deleteFiles(ctx, task.attachmentIds ?? []);
    await deleteCommentsFor(ctx, { taskId: args.id });
    await ctx.db.delete("tasks", args.id);
    return null;
  },
});
