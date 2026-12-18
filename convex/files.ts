// File uploads to the Google Cloud Storage bucket.
//
// Flow: `createUpload` (action) validates the file and returns signed PUT URLs → the browser
// PUTs the original (and an optional WebP display preview) straight to the bucket →
// `finalize` (mutation) records a `files` row and returns its id, which task / comment /
// reference / whiteboard mutations accept. Deleting goes through `deleteFiles` in fileRefs.ts.
import { v } from "convex/values";
import { action, internalAction, internalQuery, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { fileRef } from "./schema";
import { classifyFileRef } from "./fileRefs";
import {
  UPLOAD_AREAS,
  attachmentDisposition,
  checkPreview,
  checkUpload,
  deleteObject,
  extensionForUpload,
  newObjectKey,
  parseObjectKey,
  previewKeyFor,
  signedUpload,
  signedUrl,
} from "./gcs";

const MAX_NAME = 255;

const uploadArea = v.union(
  v.literal("tasks"),
  v.literal("comments"),
  v.literal("references"),
  v.literal("whiteboard"),
  v.literal("drive"),
  v.literal("recipes"),
);

const signedPut = v.object({
  key: v.string(),
  url: v.string(),
  headers: v.record(v.string(), v.string()),
});

/**
 * Legacy Convex-storage upload URL. Kept so the previously deployed frontend keeps working
 * until it is replaced; new code uses `createUpload` + `finalize`.
 */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Validates an upload and returns signed PUT URLs for the original and, when asked, its
 * display preview. Each PUT must send exactly the returned `headers`.
 */
export const createUpload = action({
  args: {
    area: uploadArea,
    contentType: v.string(),
    size: v.number(),
    name: v.optional(v.string()),
    preview: v.optional(v.object({ contentType: v.string(), size: v.number() })),
  },
  returns: v.object({
    // Normalised content type: send it (it is also in `original.headers`) and pass it to
    // `finalize`.
    contentType: v.string(),
    original: signedPut,
    preview: v.union(signedPut, v.null()),
  }),
  handler: async (_ctx, args) => {
    const contentType = checkUpload(args.area, args.contentType, args.size);
    if (args.preview) {
      if (!contentType.startsWith("image/")) throw new Error("Only images can have a preview");
      checkPreview(args.preview.contentType, args.preview.size);
    }
    const key = newObjectKey(args.area, contentType, extensionForUpload(contentType, args.name));
    const original = await signedUpload(key, contentType, args.size);
    const preview = args.preview
      ? await signedUpload(previewKeyFor(key), "image/webp", args.preview.size)
      : null;
    return { contentType, original, preview };
  },
});

/** Records an uploaded object (after the PUTs succeeded) and returns its `files` id. */
export const finalize = mutation({
  args: {
    key: v.string(),
    previewKey: v.optional(v.string()),
    contentType: v.string(),
    size: v.number(),
    name: v.optional(v.string()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    uploadedById: v.optional(v.id("people")),
  },
  returns: v.id("files"),
  handler: async (ctx, args) => {
    const parsed = parseObjectKey(args.key);
    if (!parsed || !(UPLOAD_AREAS as readonly string[]).includes(parsed.area)) {
      throw new Error("Invalid upload key");
    }
    const contentType = checkUpload(parsed.area, args.contentType, args.size);
    if (args.previewKey !== undefined && args.previewKey !== previewKeyFor(args.key)) {
      throw new Error("Invalid preview key");
    }
    const existing = await ctx.db
      .query("files")
      .withIndex("by_key", (q) => q.eq("key", args.key))
      .first();
    if (existing) throw new Error("This upload was already saved");
    if (args.uploadedById && !(await ctx.db.get("people", args.uploadedById))) {
      throw new Error("Person not found");
    }
    const dimension = (n: number | undefined) =>
      n !== undefined && Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
    const name = args.name?.trim().slice(0, MAX_NAME) || undefined;
    return await ctx.db.insert("files", {
      key: args.key,
      previewKey: args.previewKey,
      contentType,
      size: args.size,
      name,
      width: dimension(args.width),
      height: dimension(args.height),
      uploadedById: args.uploadedById,
    });
  },
});

export const getDownloadInfo = internalQuery({
  args: { fileId: fileRef },
  handler: async (ctx, args) => {
    const c = classifyFileRef(ctx, args.fileId);
    if (c.kind === "file") {
      const file = await ctx.db.get("files", c.id);
      if (!file) return null;
      return {
        kind: "file" as const,
        key: file.key,
        name: file.name ?? null,
        contentType: file.contentType,
        createdAt: file._creationTime,
      };
    }
    if (c.kind === "legacy") {
      const url = await ctx.storage.getUrl(c.id);
      return url ? { kind: "legacy" as const, url } : null;
    }
    return null;
  },
});

function defaultFilename(key: string, createdAt: number): string {
  const parsed = parseObjectKey(key);
  const date = new Date(createdAt).toISOString().slice(0, 10);
  return `envo-${parsed?.area ?? "file"}-${date}.${parsed?.ext ?? "bin"}`;
}

/**
 * A short-lived URL that downloads the original (Content-Disposition: attachment) under its
 * original filename. Legacy Convex files return their plain URL (no disposition control).
 */
export const downloadUrl = action({
  args: { fileId: fileRef },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args): Promise<string | null> => {
    const info = await ctx.runQuery(internal.files.getDownloadInfo, { fileId: args.fileId });
    if (!info) return null;
    if (info.kind === "legacy") return info.url;
    const filename = info.name ?? defaultFilename(info.key, info.createdAt);
    return await signedUrl({
      method: "GET",
      key: info.key,
      expiresIn: 300,
      query: { "response-content-disposition": attachmentDisposition(filename) },
    });
  },
});

/** Deletes bucket objects whose `files` rows are already gone. A missing object is fine. */
export const deleteObjects = internalAction({
  args: { keys: v.array(v.string()) },
  returns: v.null(),
  handler: async (_ctx, args) => {
    for (const key of args.keys) {
      if (!parseObjectKey(key) && !parseObjectKey(key.replace(/\.preview\.webp$/, ".webp"))) {
        console.warn("Refusing to delete an unexpected key", key);
        continue;
      }
      try {
        await deleteObject(key);
      } catch (err) {
        console.error("Failed to delete storage object", key, err);
      }
    }
    return null;
  },
});
