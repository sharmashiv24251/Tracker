// Shared server-side helpers (no Convex functions are registered here).
import { MutationCtx, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { deleteFiles } from "./fileRefs";

export type PersonSummary = { _id: Id<"people">; name: string };

export async function resolvePeople(
  ctx: QueryCtx,
  ids: Iterable<Id<"people">>,
): Promise<Map<Id<"people">, Doc<"people">>> {
  const people = new Map<Id<"people">, Doc<"people">>();
  for (const id of new Set(ids)) {
    const person = await ctx.db.get("people", id);
    if (person) people.set(id, person);
  }
  return people;
}

export function personSummary(person: Doc<"people"> | null | undefined): PersonSummary | null {
  return person ? { _id: person._id, name: person.name } : null;
}

/** Cached campaign / campaign-project lookups for list queries. */
export function campaignResolver(ctx: QueryCtx) {
  const campaigns = new Map<Id<"campaigns">, Doc<"campaigns"> | null>();
  const projects = new Map<Id<"campaignProjects">, Doc<"campaignProjects"> | null>();
  return async (item: {
    campaignId?: Id<"campaigns">;
    campaignProjectId?: Id<"campaignProjects">;
  }): Promise<{
    campaign: Doc<"campaigns"> | null;
    campaignProject: Doc<"campaignProjects"> | null;
  }> => {
    let campaign: Doc<"campaigns"> | null = null;
    let campaignProject: Doc<"campaignProjects"> | null = null;
    if (item.campaignId) {
      if (!campaigns.has(item.campaignId)) {
        campaigns.set(item.campaignId, await ctx.db.get("campaigns", item.campaignId));
      }
      campaign = campaigns.get(item.campaignId) ?? null;
    }
    if (item.campaignProjectId) {
      if (!projects.has(item.campaignProjectId)) {
        projects.set(
          item.campaignProjectId,
          await ctx.db.get("campaignProjects", item.campaignProjectId),
        );
      }
      campaignProject = projects.get(item.campaignProjectId) ?? null;
      // A project only counts when it belongs to the item's campaign.
      if (campaignProject && campaign && campaignProject.campaignId !== campaign._id) {
        campaignProject = null;
      }
    }
    return { campaign, campaignProject };
  };
}

type Placement = {
  campaignId: Id<"campaigns"> | undefined;
  campaignProjectId: Id<"campaignProjects"> | undefined;
};

/**
 * Resolves the campaign placement of an item after an update.
 * `undefined` arg = keep current, `null` = clear, id = set.
 * Setting a project implies its campaign; changing / clearing the campaign drops a project
 * that no longer belongs to it.
 */
export async function resolvePlacement(
  ctx: QueryCtx,
  current: Placement,
  next: {
    campaignId?: Id<"campaigns"> | null;
    campaignProjectId?: Id<"campaignProjects"> | null;
  },
): Promise<Placement> {
  let campaignId =
    next.campaignId === undefined ? current.campaignId : (next.campaignId ?? undefined);
  let campaignProjectId =
    next.campaignProjectId === undefined
      ? current.campaignProjectId
      : (next.campaignProjectId ?? undefined);

  if (next.campaignId) {
    const campaign = await ctx.db.get("campaigns", next.campaignId);
    if (!campaign) throw new Error("Campaign not found");
  }

  if (campaignProjectId) {
    const project = await ctx.db.get("campaignProjects", campaignProjectId);
    if (!project) {
      if (next.campaignProjectId) throw new Error("Project not found");
      campaignProjectId = undefined;
    } else if (next.campaignProjectId) {
      // Explicitly chosen project wins and implies its campaign.
      campaignId = project.campaignId;
    } else if (project.campaignId !== campaignId) {
      campaignProjectId = undefined;
    }
  }
  return { campaignId, campaignProjectId };
}

// --- Project placement (content to-dos and references) -----------------------------------

/** Cached project / channel lookups for list queries. */
export function placementResolver(ctx: QueryCtx) {
  const projects = new Map<Id<"projects">, Doc<"projects"> | null>();
  const channels = new Map<Id<"channels">, Doc<"channels"> | null>();
  return async (item: {
    projectId?: Id<"projects">;
    channelId?: Id<"channels">;
  }): Promise<{ project: Doc<"projects"> | null; channel: Doc<"channels"> | null }> => {
    let project: Doc<"projects"> | null = null;
    let channel: Doc<"channels"> | null = null;
    if (item.projectId) {
      if (!projects.has(item.projectId)) {
        projects.set(item.projectId, await ctx.db.get("projects", item.projectId));
      }
      project = projects.get(item.projectId) ?? null;
    }
    if (item.channelId) {
      if (!channels.has(item.channelId)) {
        channels.set(item.channelId, await ctx.db.get("channels", item.channelId));
      }
      channel = channels.get(item.channelId) ?? null;
      // A channel only counts when it belongs to the item's project.
      if (channel && channel.projectId !== project?._id) channel = null;
    }
    return { project, channel };
  };
}

export type ProjectPlacement = {
  projectId: Id<"projects"> | undefined;
  channelId: Id<"channels"> | undefined;
};

/**
 * Where an item lands after an update. `undefined` = keep current, `null` = clear, id = set.
 * Setting a channel implies its project; changing / clearing the project drops a channel that
 * no longer belongs to it.
 */
export async function resolveProjectPlacement(
  ctx: QueryCtx,
  current: ProjectPlacement,
  next: { projectId?: Id<"projects"> | null; channelId?: Id<"channels"> | null },
): Promise<ProjectPlacement> {
  let projectId = next.projectId === undefined ? current.projectId : (next.projectId ?? undefined);
  let channelId = next.channelId === undefined ? current.channelId : (next.channelId ?? undefined);

  if (next.projectId && !(await ctx.db.get("projects", next.projectId))) {
    throw new Error("Project not found");
  }
  if (channelId) {
    const channel = await ctx.db.get("channels", channelId);
    if (!channel) {
      if (next.channelId) throw new Error("Channel not found");
      channelId = undefined;
    } else if (next.channelId) {
      projectId = channel.projectId;
    } else if (channel.projectId !== projectId) {
      channelId = undefined;
    }
  }
  return { projectId, channelId };
}

/**
 * LEGACY: maps a campaign / campaign project (sent by the previously deployed frontend, or
 * found on old rows) to its project / channel, creating and linking them the first time.
 * `null` / `undefined` in → `undefined` out.
 */
export async function projectFromLegacy(
  ctx: MutationCtx,
  campaignId: Id<"campaigns"> | null | undefined,
  campaignProjectId: Id<"campaignProjects"> | null | undefined,
): Promise<ProjectPlacement> {
  let campaign = campaignId ? await ctx.db.get("campaigns", campaignId) : null;
  const campaignProject = campaignProjectId
    ? await ctx.db.get("campaignProjects", campaignProjectId)
    : null;
  if (campaignProject && (!campaign || campaign._id !== campaignProject.campaignId)) {
    campaign = await ctx.db.get("campaigns", campaignProject.campaignId);
  }
  if (!campaign) return { projectId: undefined, channelId: undefined };

  let projectId = campaign.projectId;
  if (!projectId || !(await ctx.db.get("projects", projectId))) {
    projectId = await findOrCreateProject(ctx, campaign.name, campaign.color);
    await ctx.db.patch("campaigns", campaign._id, { projectId });
  }
  if (!campaignProject) return { projectId, channelId: undefined };

  let channelId = campaignProject.channelId;
  const channel = channelId ? await ctx.db.get("channels", channelId) : null;
  if (!channel || channel.projectId !== projectId) {
    channelId = await findOrCreateChannel(ctx, projectId, campaignProject.name);
    await ctx.db.patch("campaignProjects", campaignProject._id, { channelId });
  }
  return { projectId, channelId };
}

/** Old campaign names that are the same thing as a project with another name. */
const PROJECT_ALIASES: Record<string, string> = {
  gudnweird: "good weird",
  goodweird: "good weird",
  "good n weird": "good weird",
  "givegive": "give give",
  "gud for us": "gudforus",
};

export function projectKey(name: string): string {
  const k = name.trim().toLowerCase().replace(/\s+/g, " ");
  return PROJECT_ALIASES[k] ?? k;
}

/** The project with this name (case-insensitive, aliases included), created if missing. */
export async function findOrCreateProject(
  ctx: MutationCtx,
  name: string,
  color: string,
): Promise<Id<"projects">> {
  const key = projectKey(name);
  const all = await ctx.db.query("projects").take(500);
  const found = all.find((p) => projectKey(p.name) === key);
  if (found) return found._id;
  return await ctx.db.insert("projects", { name: name.trim(), color });
}

export async function findOrCreateChannel(
  ctx: MutationCtx,
  projectId: Id<"projects">,
  name: string,
): Promise<Id<"channels">> {
  const key = name.trim().toLowerCase();
  const existing = await ctx.db
    .query("channels")
    .withIndex("by_projectId", (q) => q.eq("projectId", projectId))
    .take(200);
  const found = existing.find((c) => c.name.trim().toLowerCase() === key);
  if (found) return found._id;
  return await ctx.db.insert("channels", { projectId, name: name.trim() });
}

/** Deletes every notification produced by a comment. */
export async function deleteNotificationsForComment(
  ctx: MutationCtx,
  commentId: Id<"comments">,
) {
  const notifications = await ctx.db
    .query("notifications")
    .withIndex("by_commentId", (q) => q.eq("commentId", commentId))
    .take(100);
  for (const n of notifications) {
    await ctx.db.delete("notifications", n._id);
  }
}

/** Deletes all comments (and their notifications) on a reference or task. */
export async function deleteCommentsFor(
  ctx: MutationCtx,
  target: { referenceId: Id<"references"> } | { taskId: Id<"tasks"> },
) {
  const comments =
    "referenceId" in target
      ? await ctx.db
          .query("comments")
          .withIndex("by_referenceId", (q) => q.eq("referenceId", target.referenceId))
          .take(1000)
      : await ctx.db
          .query("comments")
          .withIndex("by_taskId", (q) => q.eq("taskId", target.taskId))
          .take(1000);
  for (const comment of comments) {
    await deleteComment(ctx, comment);
  }
}

/** Deletes a comment with its notifications and its attached files. */
export async function deleteComment(ctx: MutationCtx, comment: Doc<"comments">) {
  await deleteNotificationsForComment(ctx, comment._id);
  await deleteFiles(ctx, comment.attachmentIds ?? []);
  await ctx.db.delete("comments", comment._id);
}

export function excerptOf(body: string, max = 140): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
