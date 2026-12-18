import { v } from "convex/values";
import { QueryCtx, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { Doc, Id } from "./_generated/dataModel";
import { fileRef, referenceKind } from "./schema";
import { ResolvedFile, classifyFileRef, deleteFiles, resolveFile } from "./fileRefs";
import { parseLink } from "../lib/links";
import {
  PersonSummary,
  campaignResolver,
  deleteCommentsFor,
  personSummary,
  placementResolver,
  projectFromLegacy,
  resolvePlacement,
  resolveProjectPlacement,
} from "./helpers";

const LIST_LIMIT = 500;
const MAX_TITLE = 300;
const MAX_NOTE = 5000;

type ReferenceView = Doc<"references"> & {
  /** Original upload URL (kept for the previous frontend; same as `media.url`). */
  mediaUrl: string | null;
  /** Uploaded image / video: original `url`, display `previewUrl`, name, size… */
  media: ResolvedFile | null;
  thumbUrl: string | null;
  addedBy: PersonSummary | null;
  project: Doc<"projects"> | null;
  channel: Doc<"channels"> | null;
  /** LEGACY, for the previously deployed frontend. */
  campaign: Doc<"campaigns"> | null;
  campaignProject: Doc<"campaignProjects"> | null;
};

async function enrich(
  ctx: QueryCtx,
  refs: Doc<"references">[],
): Promise<ReferenceView[]> {
  const resolveCampaign = campaignResolver(ctx);
  const resolveProject = placementResolver(ctx);
  const people = new Map<Id<"people">, PersonSummary | null>();
  const out: ReferenceView[] = [];
  for (const ref of refs) {
    const media = ref.storageId ? await resolveFile(ctx, ref.storageId) : null;
    const storedThumb = ref.thumbnailStorageId
      ? (await resolveFile(ctx, ref.thumbnailStorageId)).previewUrl
      : null;
    let addedBy: PersonSummary | null = null;
    if (ref.addedById) {
      if (!people.has(ref.addedById)) {
        people.set(ref.addedById, personSummary(await ctx.db.get("people", ref.addedById)));
      }
      addedBy = people.get(ref.addedById) ?? null;
    }
    const { campaign, campaignProject } = await resolveCampaign(ref);
    const { project, channel } = await resolveProject(ref);
    out.push({
      ...ref,
      mediaUrl: media?.url ?? null,
      media,
      thumbUrl: storedThumb ?? ref.thumbnailUrl ?? null,
      addedBy,
      project,
      channel,
      campaign,
      campaignProject,
    });
  }
  return out;
}

function cleanText(value: string | undefined, max: number): string | undefined {
  const t = value?.trim();
  if (!t) return undefined;
  return t.length > max ? t.slice(0, max) : t;
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const refs = await ctx.db.query("references").order("desc").take(LIST_LIMIT);
    return await enrich(ctx, refs);
  },
});

export const get = query({
  args: { id: v.id("references") },
  handler: async (ctx, args) => {
    const ref = await ctx.db.get("references", args.id);
    if (!ref) return null;
    const [view] = await enrich(ctx, [ref]);
    return view ?? null;
  },
});

export const create = mutation({
  args: {
    kind: referenceKind,
    url: v.optional(v.string()),
    storageId: v.optional(fileRef),
    mimeType: v.optional(v.string()),
    title: v.optional(v.string()),
    note: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    channelId: v.optional(v.id("channels")),
    // LEGACY placement (previously deployed frontend); mapped to project / channel.
    campaignId: v.optional(v.id("campaigns")),
    campaignProjectId: v.optional(v.id("campaignProjects")),
    addedById: v.optional(v.id("people")),
  },
  handler: async (ctx, args) => {
    if (args.addedById && !(await ctx.db.get("people", args.addedById))) {
      throw new Error("Person not found");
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
    const common = {
      title: cleanText(args.title, MAX_TITLE),
      note: cleanText(args.note, MAX_NOTE),
      projectId: placement.projectId,
      channelId: placement.channelId,
      campaignId: legacy.campaignId,
      campaignProjectId: legacy.campaignProjectId,
      addedById: args.addedById,
      commentCount: 0,
    };

    if (args.kind === "link") {
      const parsed = args.url ? parseLink(args.url) : null;
      if (!parsed) throw new Error("That doesn't look like a valid link");
      const id = await ctx.db.insert("references", {
        ...common,
        kind: "link",
        url: parsed.url,
        provider: parsed.provider,
        unfurlStatus: "pending",
      });
      await ctx.scheduler.runAfter(0, internal.unfurl.run, { id });
      return id;
    }

    if (!args.storageId) throw new Error("A file is required");
    const c = classifyFileRef(ctx, args.storageId);
    const file =
      c.kind === "file"
        ? await ctx.db.get("files", c.id)
        : c.kind === "legacy"
          ? await ctx.db.system.get("_storage", c.id)
          : null;
    if (!file) throw new Error("Uploaded file not found");
    return await ctx.db.insert("references", {
      ...common,
      kind: args.kind,
      storageId: args.storageId,
      mimeType: args.mimeType ?? file.contentType,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("references"),
    title: v.optional(v.string()),
    note: v.optional(v.string()),
    projectId: v.optional(v.union(v.id("projects"), v.null())),
    channelId: v.optional(v.union(v.id("channels"), v.null())),
    // LEGACY placement (previously deployed frontend).
    campaignId: v.optional(v.union(v.id("campaigns"), v.null())),
    campaignProjectId: v.optional(v.union(v.id("campaignProjects"), v.null())),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get("references", args.id);
    if (!existing) throw new Error("Reference not found");
    const patch: Partial<{
      title: string | undefined;
      note: string | undefined;
      projectId: Id<"projects"> | undefined;
      channelId: Id<"channels"> | undefined;
      campaignId: Id<"campaigns"> | undefined;
      campaignProjectId: Id<"campaignProjects"> | undefined;
    }> = {};
    if (args.title !== undefined) patch.title = cleanText(args.title, MAX_TITLE);
    if (args.note !== undefined) patch.note = cleanText(args.note, MAX_NOTE);
    if (args.campaignId !== undefined || args.campaignProjectId !== undefined) {
      const placement = await resolvePlacement(
        ctx,
        { campaignId: existing.campaignId, campaignProjectId: existing.campaignProjectId },
        { campaignId: args.campaignId, campaignProjectId: args.campaignProjectId },
      );
      patch.campaignId = placement.campaignId;
      patch.campaignProjectId = placement.campaignProjectId;
      const mapped = await projectFromLegacy(ctx, placement.campaignId, placement.campaignProjectId);
      patch.projectId = mapped.projectId;
      patch.channelId = mapped.channelId;
    } else if (args.projectId !== undefined || args.channelId !== undefined) {
      const placement = await resolveProjectPlacement(
        ctx,
        { projectId: existing.projectId, channelId: existing.channelId },
        { projectId: args.projectId, channelId: args.channelId },
      );
      patch.projectId = placement.projectId;
      patch.channelId = placement.channelId;
    }
    await ctx.db.patch("references", args.id, patch);
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id("references") },
  handler: async (ctx, args) => {
    const ref = await ctx.db.get("references", args.id);
    if (!ref) return null;
    await deleteFiles(ctx, [ref.storageId, ref.thumbnailStorageId]);
    await deleteCommentsFor(ctx, { referenceId: args.id });
    await ctx.db.delete("references", args.id);
    return null;
  },
});

export const refreshPreview = mutation({
  args: { id: v.id("references") },
  handler: async (ctx, args) => {
    const ref = await ctx.db.get("references", args.id);
    if (!ref) throw new Error("Reference not found");
    if (ref.kind !== "link" || !ref.url) return null;
    await ctx.db.patch("references", args.id, { unfurlStatus: "pending" });
    await ctx.scheduler.runAfter(0, internal.unfurl.run, { id: args.id });
    return null;
  },
});
