import { v } from "convex/values";
import { paginationOptsValidator } from "convex/server";
import { QueryCtx, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { FileRef, classifyFileRef } from "./fileRefs";
import { FileArea, deleteObject, newObjectKey, putObject } from "./gcs";
import { projectFromLegacy } from "./helpers";

const BATCH = 200;

/** Sets `space: "coding"` on tasks created before spaces existed. Re-schedules until done. */
export const backfillTaskSpace = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tasks = await ctx.db
      .query("tasks")
      .withIndex("by_space", (q) => q.eq("space", undefined))
      .take(BATCH);
    for (const task of tasks) {
      await ctx.db.patch("tasks", task._id, { space: "coding" });
    }
    if (tasks.length === BATCH) {
      await ctx.scheduler.runAfter(0, internal.migrations.backfillTaskSpace, {});
    }
    return { updated: tasks.length, done: tasks.length < BATCH };
  },
});

// ---------------------------------------------------------------- Convex storage → GCS

const legacyTable = v.union(
  v.literal("tasks"),
  v.literal("comments"),
  v.literal("references"),
  v.literal("whiteboardItems"),
);
type LegacyTable = "tasks" | "comments" | "references" | "whiteboardItems";

const legacyField = v.union(
  v.literal("attachmentIds"),
  v.literal("storageId"),
  v.literal("thumbnailStorageId"),
);
type LegacyField = "attachmentIds" | "storageId" | "thumbnailStorageId";

const LEGACY_TABLES: LegacyTable[] = ["tasks", "comments", "references", "whiteboardItems"];

type LegacyRef = {
  docId: string;
  field: LegacyField;
  storageId: Id<"_storage">;
  contentType: string | null;
  size: number;
  exists: boolean;
};

function areaFor(table: LegacyTable, field: LegacyField): FileArea {
  if (table === "references") return field === "thumbnailStorageId" ? "unfurl" : "references";
  if (table === "whiteboardItems") return "whiteboard";
  return table;
}

/** Every file reference a document holds, by field. */
function refsOf(
  table: LegacyTable,
  doc: {
    attachmentIds?: FileRef[];
    storageId?: FileRef;
    thumbnailStorageId?: FileRef;
  },
): { field: LegacyField; ref: FileRef }[] {
  const out: { field: LegacyField; ref: FileRef }[] = [];
  if (table === "tasks" || table === "comments") {
    for (const ref of doc.attachmentIds ?? []) out.push({ field: "attachmentIds", ref });
  } else {
    if (doc.storageId) out.push({ field: "storageId", ref: doc.storageId });
    if (table === "references" && doc.thumbnailStorageId) {
      out.push({ field: "thumbnailStorageId", ref: doc.thumbnailStorageId });
    }
  }
  return out;
}

async function pageOf(
  ctx: QueryCtx,
  table: LegacyTable,
  paginationOpts: { numItems: number; cursor: string | null },
) {
  switch (table) {
    case "tasks":
      return await ctx.db.query("tasks").paginate(paginationOpts);
    case "comments":
      return await ctx.db.query("comments").paginate(paginationOpts);
    case "references":
      return await ctx.db.query("references").paginate(paginationOpts);
    case "whiteboardItems":
      return await ctx.db.query("whiteboardItems").paginate(paginationOpts);
  }
}

/** One page of a table's documents, reduced to the Convex-storage references they hold. */
export const legacyRefsPage = internalQuery({
  args: { table: legacyTable, paginationOpts: paginationOptsValidator },
  handler: async (ctx, args) => {
    const page = await pageOf(ctx, args.table, args.paginationOpts);
    const refs: LegacyRef[] = [];
    for (const doc of page.page) {
      for (const { field, ref } of refsOf(args.table, doc)) {
        const c = classifyFileRef(ctx, ref);
        if (c.kind !== "legacy") continue;
        const meta = await ctx.db.system.get("_storage", c.id);
        refs.push({
          docId: doc._id,
          field,
          storageId: c.id,
          contentType: meta?.contentType ?? null,
          size: meta?.size ?? 0,
          exists: meta !== null,
        });
      }
    }
    return { refs, isDone: page.isDone, continueCursor: page.continueCursor };
  },
});

/**
 * Points one document field at a new `files` row instead of a Convex-storage id. Returns false
 * (and writes nothing) when the document no longer holds that id.
 */
export const swapLegacyRef = internalMutation({
  args: {
    table: legacyTable,
    docId: v.string(),
    field: legacyField,
    storageId: v.id("_storage"),
    key: v.string(),
    contentType: v.string(),
    size: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const newFile = () =>
      ctx.db.insert("files", { key: args.key, contentType: args.contentType, size: args.size });
    const swapArray = async (list: FileRef[] | undefined) => {
      if (!list?.includes(args.storageId)) return null;
      const fileId = await newFile();
      return list.map((id) => (id === args.storageId ? fileId : id));
    };

    if (args.table === "tasks") {
      const id = ctx.db.normalizeId("tasks", args.docId);
      const doc = id ? await ctx.db.get("tasks", id) : null;
      if (!doc || args.field !== "attachmentIds") return false;
      const next = await swapArray(doc.attachmentIds);
      if (!next) return false;
      await ctx.db.patch("tasks", doc._id, { attachmentIds: next });
      return true;
    }

    if (args.table === "comments") {
      const id = ctx.db.normalizeId("comments", args.docId);
      const doc = id ? await ctx.db.get("comments", id) : null;
      if (!doc || args.field !== "attachmentIds") return false;
      const next = await swapArray(doc.attachmentIds);
      if (!next) return false;
      await ctx.db.patch("comments", doc._id, { attachmentIds: next });
      return true;
    }

    if (args.table === "references") {
      const id = ctx.db.normalizeId("references", args.docId);
      const doc = id ? await ctx.db.get("references", id) : null;
      if (!doc) return false;
      if (args.field === "storageId" && doc.storageId === args.storageId) {
        await ctx.db.patch("references", doc._id, { storageId: await newFile() });
        return true;
      }
      if (args.field === "thumbnailStorageId" && doc.thumbnailStorageId === args.storageId) {
        await ctx.db.patch("references", doc._id, { thumbnailStorageId: await newFile() });
        return true;
      }
      return false;
    }

    const id = ctx.db.normalizeId("whiteboardItems", args.docId);
    const doc = id ? await ctx.db.get("whiteboardItems", id) : null;
    if (!doc || args.field !== "storageId" || doc.storageId !== args.storageId) return false;
    await ctx.db.patch("whiteboardItems", doc._id, { storageId: await newFile() });
    return true;
  },
});

type TableReport = {
  refs: number;
  bytes: number;
  migrated: number;
  missing: number;
  skipped: number;
  failed: number;
};

/**
 * Copies every file still referenced as a Convex `_storage` id into the bucket (normal key
 * layout, no preview), records a `files` row and repoints the document at it. Idempotent:
 * migrated references are no longer `_storage` ids, so re-running (e.g. after a timeout) only
 * picks up what is left. Never deletes anything from Convex storage — see
 * `deleteUnreferencedConvexFiles`.
 */
export const migrateStorageToGcs = internalAction({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    const tables: Record<string, TableReport> = {};
    let totalRefs = 0;
    let totalBytes = 0;
    const errors: string[] = [];

    for (const table of LEGACY_TABLES) {
      const report: TableReport = {
        refs: 0,
        bytes: 0,
        migrated: 0,
        missing: 0,
        skipped: 0,
        failed: 0,
      };
      tables[table] = report;
      let cursor: string | null = null;
      for (;;) {
        const page: { refs: LegacyRef[]; isDone: boolean; continueCursor: string } =
          await ctx.runQuery(internal.migrations.legacyRefsPage, {
            table,
            paginationOpts: { numItems: 100, cursor },
          });
        for (const ref of page.refs) {
          report.refs++;
          totalRefs++;
          if (!ref.exists) {
            report.missing++;
            continue;
          }
          report.bytes += ref.size;
          totalBytes += ref.size;
          if (dryRun) continue;
          try {
            const blob = await ctx.storage.get(ref.storageId);
            if (!blob) {
              report.missing++;
              continue;
            }
            const contentType = ref.contentType || blob.type || "application/octet-stream";
            const key = newObjectKey(areaFor(table, ref.field), contentType);
            await putObject(key, blob, contentType);
            const swapped: boolean = await ctx.runMutation(internal.migrations.swapLegacyRef, {
              table,
              docId: ref.docId,
              field: ref.field,
              storageId: ref.storageId,
              key,
              contentType,
              size: blob.size,
            });
            if (swapped) {
              report.migrated++;
            } else {
              // The document changed meanwhile; don't leave an orphaned object behind.
              report.skipped++;
              await deleteObject(key);
            }
          } catch (err) {
            report.failed++;
            if (errors.length < 20) {
              errors.push(`${table}/${ref.docId}/${ref.field}: ${String(err).slice(0, 200)}`);
            }
          }
        }
        if (page.isDone) break;
        cursor = page.continueCursor;
      }
    }
    return { dryRun, tables, totalRefs, totalBytes, errors };
  },
});

/**
 * Deletes Convex-storage files that no document references any more (run only after the
 * migration has been verified). Processes up to `limit` stored files per call; re-run while
 * `done` is false.
 */
export const deleteUnreferencedConvexFiles = internalMutation({
  args: { dryRun: v.optional(v.boolean()), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    const referenced = new Set<string>();
    const collect = (table: LegacyTable, docs: Parameters<typeof refsOf>[1][]) => {
      for (const doc of docs) for (const { ref } of refsOf(table, doc)) referenced.add(ref);
    };
    collect("tasks", await ctx.db.query("tasks").take(10000));
    collect("comments", await ctx.db.query("comments").take(10000));
    collect("references", await ctx.db.query("references").take(10000));
    collect("whiteboardItems", await ctx.db.query("whiteboardItems").take(10000));

    const limit = Math.max(1, Math.min(args.limit ?? 2000, 4000));
    const stored = await ctx.db.system.query("_storage").take(limit + 1);
    const batch = stored.slice(0, limit);
    let kept = 0;
    let unreferenced = 0;
    let bytes = 0;
    for (const file of batch) {
      if (referenced.has(file._id)) {
        kept++;
        continue;
      }
      unreferenced++;
      bytes += file.size;
      if (!dryRun) await ctx.storage.delete(file._id);
    }
    return {
      dryRun,
      scanned: batch.length,
      kept,
      // Deleted (or, on a dry run, would be deleted).
      unreferenced,
      bytes,
      done: dryRun || stored.length <= limit,
    };
  },
});

// ---------------------------------------------------------------- Campaigns → projects

/**
 * Makes projects the one shared entity: links every campaign to its project (same name,
 * aliases included, e.g. "Gudnweird" → "Good Weird"; created if missing), every campaign
 * project to a channel of that project, and sets `projectId` / `channelId` on the content
 * to-dos and references still filed only by campaign. Idempotent: run again after the old
 * frontend is gone to catch anything it filed in the meantime.
 */
export const unifyProjects = internalMutation({
  args: {},
  handler: async (ctx) => {
    let campaigns = 0;
    let channels = 0;
    for (const campaignProject of await ctx.db.query("campaignProjects").take(1000)) {
      await projectFromLegacy(ctx, campaignProject.campaignId, campaignProject._id);
      channels++;
    }
    for (const campaign of await ctx.db.query("campaigns").take(1000)) {
      await projectFromLegacy(ctx, campaign._id, undefined);
      campaigns++;
    }

    let tasks = 0;
    for (const task of await ctx.db
      .query("tasks")
      .withIndex("by_space", (q) => q.eq("space", "content"))
      .take(2000)) {
      if (task.projectId || !task.campaignId) continue;
      const placement = await projectFromLegacy(ctx, task.campaignId, task.campaignProjectId);
      await ctx.db.patch("tasks", task._id, placement);
      tasks++;
    }

    let references = 0;
    for (const ref of await ctx.db.query("references").take(2000)) {
      if (ref.projectId || !ref.campaignId) continue;
      const placement = await projectFromLegacy(ctx, ref.campaignId, ref.campaignProjectId);
      await ctx.db.patch("references", ref._id, placement);
      references++;
    }
    return { campaigns, channels, tasks, references };
  },
});

