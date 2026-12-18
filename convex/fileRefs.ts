// Shared file-reference helpers (no Convex functions are registered here).
// A file reference is an `Id<"files">` (Google Cloud Storage) or, until the legacy data is
// migrated, an `Id<"_storage">` (Convex file storage). Everything that reads or deletes a
// stored file goes through this module.
import { Infer } from "convex/values";
import { MutationCtx, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { fileRef } from "./schema";
import { publicObjectUrl } from "./gcs";

export type FileRef = Infer<typeof fileRef>;

export type ResolvedFile = {
  id: FileRef;
  /** Full-quality original (lightbox, "Open original", video playback). */
  url: string | null;
  /** Small display copy when one exists, else the original. Use for grids, cards, thumbnails. */
  previewUrl: string | null;
  contentType: string | null;
  size: number | null;
  name: string | null;
  width: number | null;
  height: number | null;
};

type Classified =
  { kind: "file"; id: Id<"files"> } | { kind: "legacy"; id: Id<"_storage"> } | { kind: "invalid" };

export function classifyFileRef(ctx: QueryCtx, ref: string): Classified {
  const fileId = ctx.db.normalizeId("files", ref);
  if (fileId) return { kind: "file", id: fileId };
  const storageId = ctx.db.system.normalizeId("_storage", ref);
  if (storageId) return { kind: "legacy", id: storageId };
  return { kind: "invalid" };
}

function missing(id: FileRef): ResolvedFile {
  return {
    id,
    url: null,
    previewUrl: null,
    contentType: null,
    size: null,
    name: null,
    width: null,
    height: null,
  };
}

export function resolvedFromDoc(file: Doc<"files">): ResolvedFile {
  const url = publicObjectUrl(file.key);
  return {
    id: file._id,
    url,
    previewUrl: (file.previewKey ? publicObjectUrl(file.previewKey) : null) ?? url,
    contentType: file.contentType,
    size: file.size,
    name: file.name ?? null,
    width: file.width ?? null,
    height: file.height ?? null,
  };
}

/** URLs and metadata for a file reference. Never throws; a missing file has null URLs. */
export async function resolveFile(ctx: QueryCtx, ref: FileRef): Promise<ResolvedFile> {
  const c = classifyFileRef(ctx, ref);
  if (c.kind === "file") {
    const file = await ctx.db.get("files", c.id);
    return file ? resolvedFromDoc(file) : missing(ref);
  }
  if (c.kind === "legacy") {
    const meta = await ctx.db.system.get("_storage", c.id);
    if (!meta) return missing(ref);
    const url = await ctx.storage.getUrl(c.id);
    return {
      ...missing(ref),
      url,
      previewUrl: url,
      contentType: meta.contentType ?? null,
      size: meta.size,
    };
  }
  return missing(ref);
}

export async function resolveFiles(
  ctx: QueryCtx,
  refs: readonly FileRef[] | undefined,
): Promise<ResolvedFile[]> {
  const out: ResolvedFile[] = [];
  for (const ref of refs ?? []) out.push(await resolveFile(ctx, ref));
  return out;
}

/** Throws unless every reference points at an existing file. */
export async function assertFilesExist(
  ctx: QueryCtx,
  refs: readonly FileRef[] | undefined,
  message = "Attachment not found",
) {
  for (const ref of refs ?? []) {
    const c = classifyFileRef(ctx, ref);
    const exists =
      c.kind === "file"
        ? (await ctx.db.get("files", c.id)) !== null
        : c.kind === "legacy"
          ? (await ctx.db.system.get("_storage", c.id)) !== null
          : false;
    if (!exists) throw new Error(message);
  }
}

/**
 * Deletes stored files: `files` rows are removed now and their bucket objects are deleted by a
 * scheduled action (mutations can't reach the network); legacy Convex files are deleted
 * directly. Already-missing files are ignored.
 */
export async function deleteFiles(ctx: MutationCtx, refs: readonly (FileRef | undefined)[]) {
  const keys: string[] = [];
  for (const ref of refs) {
    if (!ref) continue;
    const c = classifyFileRef(ctx, ref);
    if (c.kind === "file") {
      const file = await ctx.db.get("files", c.id);
      if (!file) continue;
      keys.push(file.key);
      if (file.previewKey) keys.push(file.previewKey);
      await ctx.db.delete("files", c.id);
    } else if (c.kind === "legacy") {
      try {
        await ctx.storage.delete(c.id);
      } catch {
        // Already gone: nothing to clean up.
      }
    }
  }
  if (keys.length > 0) {
    await ctx.scheduler.runAfter(0, internal.files.deleteObjects, { keys });
  }
}
