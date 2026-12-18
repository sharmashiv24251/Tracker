// Shared server-side helpers (no Convex functions are registered here).
import { MutationCtx, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";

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
  for (const storageId of comment.attachmentIds ?? []) {
    try {
      await ctx.storage.delete(storageId);
    } catch {
      // Already gone: nothing to clean up.
    }
  }
  await ctx.db.delete("comments", comment._id);
}

export function excerptOf(body: string, max = 140): string {
  const flat = body.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}
