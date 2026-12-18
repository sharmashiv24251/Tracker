// Drive: a small shared file system (folders nest to any depth; files may sit at the root).
//
// Uploads use the shared flow in files.ts with area "drive": `files.createUpload` → PUT to the
// bucket → `files.finalize` → `drive.addFile`. Deleting a folder removes its row at once (so it
// disappears from every listing) and a scheduled `purge` then deletes everything underneath it,
// in batches, together with the stored objects.
import { v } from "convex/values";
import { internalMutation, mutation, query, MutationCtx, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { fileRef } from "./schema";
import { deleteFiles, resolveFile } from "./fileRefs";
import { parseObjectKey } from "./gcs";

const MAX_NAME = 255;
/** Most folders / files returned for one folder (each). */
const MAX_LIST = 500;
const MAX_DEPTH = 100;
const MAX_TREE = 2000;
const PURGE_BATCH = 100;
const STATS_BUDGET = 4000;

// ---------------------------------------------------------------- validators

const nullableString = v.union(v.string(), v.null());
const nullableNumber = v.union(v.number(), v.null());

const resolvedFile = v.object({
  id: fileRef,
  url: nullableString,
  previewUrl: nullableString,
  contentType: nullableString,
  size: nullableNumber,
  name: nullableString,
  width: nullableNumber,
  height: nullableNumber,
});

const personRef = v.union(v.object({ _id: v.id("people"), name: v.string() }), v.null());

const crumb = v.object({ _id: v.id("driveFolders"), name: v.string() });

const folderItem = v.object({
  _id: v.id("driveFolders"),
  _creationTime: v.number(),
  name: v.string(),
  itemCount: v.number(),
  createdBy: personRef,
});

const fileItem = v.object({
  _id: v.id("driveFiles"),
  _creationTime: v.number(),
  name: v.string(),
  folderId: v.union(v.id("driveFolders"), v.null()),
  createdBy: personRef,
  file: resolvedFile,
});

// ---------------------------------------------------------------- helpers

function cleanName(raw: string, what: "Folder" | "File"): string {
  const name = raw.trim();
  if (!name) throw new Error(`${what} name can't be empty`);
  if (name.length > MAX_NAME) throw new Error(`${what} name is too long (255 characters max)`);
  if (name.includes("/")) throw new Error(`${what} names can't contain "/"`);
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (c < 32 || c === 127) throw new Error(`${what} names can't contain control characters`);
  }
  return name;
}

/**
 * The folder's chain from the top level down to the folder itself, or null when the folder or
 * one of its ancestors no longer exists (it is being deleted) or the chain is broken.
 */
async function chainOf(
  ctx: QueryCtx,
  folderId: Id<"driveFolders">,
): Promise<Doc<"driveFolders">[] | null> {
  const chain: Doc<"driveFolders">[] = [];
  let id: Id<"driveFolders"> | undefined = folderId;
  while (id) {
    if (chain.length >= MAX_DEPTH) return null;
    const folder: Doc<"driveFolders"> | null = await ctx.db.get("driveFolders", id);
    if (!folder) return null;
    chain.unshift(folder);
    id = folder.parentId;
  }
  return chain;
}

/** A live folder (it and all of its ancestors exist) or a readable error. */
async function requireFolder(
  ctx: QueryCtx,
  folderId: Id<"driveFolders">,
): Promise<Doc<"driveFolders">[]> {
  const chain = await chainOf(ctx, folderId);
  if (!chain) throw new Error("That folder no longer exists");
  return chain;
}

async function requirePerson(ctx: QueryCtx, id: Id<"people">) {
  if (!(await ctx.db.get("people", id))) throw new Error("Person not found");
}

async function bumpCount(
  ctx: MutationCtx,
  folderId: Id<"driveFolders"> | undefined,
  delta: number,
) {
  if (!folderId) return;
  const folder = await ctx.db.get("driveFolders", folderId);
  if (folder) {
    await ctx.db.patch("driveFolders", folderId, {
      itemCount: Math.max(0, folder.itemCount + delta),
    });
  }
}

async function folderNamed(
  ctx: QueryCtx,
  parentId: Id<"driveFolders"> | undefined,
  name: string,
) {
  return await ctx.db
    .query("driveFolders")
    .withIndex("by_parentId_and_name", (q) => q.eq("parentId", parentId).eq("name", name))
    .first();
}

function makePeopleLookup(ctx: QueryCtx) {
  const cache = new Map<Id<"people">, { _id: Id<"people">; name: string } | null>();
  return async (id: Id<"people"> | undefined) => {
    if (!id) return null;
    if (!cache.has(id)) {
      const p = await ctx.db.get("people", id);
      cache.set(id, p ? { _id: p._id, name: p.name } : null);
    }
    return cache.get(id) ?? null;
  };
}

// ---------------------------------------------------------------- queries

/** One folder's contents (or the root's when `folderId` is omitted). Null if it is gone. */
export const list = query({
  args: { folderId: v.optional(v.id("driveFolders")) },
  returns: v.union(
    v.object({
      folder: v.union(crumb, v.null()),
      breadcrumbs: v.array(crumb),
      folders: v.array(folderItem),
      files: v.array(fileItem),
      truncated: v.boolean(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    let chain: Doc<"driveFolders">[] = [];
    if (args.folderId) {
      const found = await chainOf(ctx, args.folderId);
      if (!found) return null;
      chain = found;
    }
    const current = chain.at(-1);
    const parentId = current?._id;
    const person = makePeopleLookup(ctx);

    const folderDocs = await ctx.db
      .query("driveFolders")
      .withIndex("by_parentId_and_name", (q) => q.eq("parentId", parentId))
      .take(MAX_LIST + 1);
    const fileDocs = await ctx.db
      .query("driveFiles")
      .withIndex("by_folderId", (q) => q.eq("folderId", parentId))
      .take(MAX_LIST + 1);

    const folders = [];
    for (const f of folderDocs.slice(0, MAX_LIST)) {
      folders.push({
        _id: f._id,
        _creationTime: f._creationTime,
        name: f.name,
        itemCount: f.itemCount,
        createdBy: await person(f.createdById),
      });
    }
    const files = [];
    for (const f of fileDocs.slice(0, MAX_LIST)) {
      files.push({
        _id: f._id,
        _creationTime: f._creationTime,
        name: f.name,
        folderId: f.folderId ?? null,
        createdBy: await person(f.createdById),
        file: await resolveFile(ctx, f.fileId),
      });
    }

    return {
      folder: current ? { _id: current._id, name: current.name } : null,
      breadcrumbs: chain.map((f) => ({ _id: f._id, name: f.name })),
      folders,
      files,
      truncated: folderDocs.length > MAX_LIST || fileDocs.length > MAX_LIST,
    };
  },
});

/** Folders and files anywhere in the Drive whose name matches, each with its parent path. */
export const search = query({
  args: { query: v.string() },
  returns: v.object({
    folders: v.array(folderItem.extend({ path: v.array(crumb) })),
    files: v.array(fileItem.extend({ path: v.array(crumb) })),
  }),
  handler: async (ctx, args) => {
    const text = args.query.trim().slice(0, 100);
    if (!text) return { folders: [], files: [] };
    const person = makePeopleLookup(ctx);

    // Parent path per folder id (null = gone / being deleted). Memoised across results.
    const paths = new Map<string, { _id: Id<"driveFolders">; name: string }[] | null>();
    const pathTo = async (parentId: Id<"driveFolders"> | undefined) => {
      if (!parentId) return [];
      if (!paths.has(parentId)) {
        const chain = await chainOf(ctx, parentId);
        paths.set(parentId, chain ? chain.map((f) => ({ _id: f._id, name: f.name })) : null);
      }
      return paths.get(parentId) ?? null;
    };

    const folderDocs = await ctx.db
      .query("driveFolders")
      .withSearchIndex("search_name", (q) => q.search("name", text))
      .take(30);
    const fileDocs = await ctx.db
      .query("driveFiles")
      .withSearchIndex("search_name", (q) => q.search("name", text))
      .take(60);

    const folders = [];
    for (const f of folderDocs) {
      const path = await pathTo(f.parentId);
      if (!path) continue;
      folders.push({
        _id: f._id,
        _creationTime: f._creationTime,
        name: f.name,
        itemCount: f.itemCount,
        createdBy: await person(f.createdById),
        path,
      });
    }
    const files = [];
    for (const f of fileDocs) {
      const path = await pathTo(f.folderId);
      if (!path) continue;
      files.push({
        _id: f._id,
        _creationTime: f._creationTime,
        name: f.name,
        folderId: f.folderId ?? null,
        createdBy: await person(f.createdById),
        file: await resolveFile(ctx, f.fileId),
        path,
      });
    }
    return { folders, files };
  },
});

/** Every folder (bounded), for the "Move to…" picker. */
export const folderTree = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("driveFolders"),
      name: v.string(),
      parentId: v.union(v.id("driveFolders"), v.null()),
    }),
  ),
  handler: async (ctx) => {
    const docs = await ctx.db.query("driveFolders").take(MAX_TREE);
    return docs.map((f) => ({ _id: f._id, name: f.name, parentId: f.parentId ?? null }));
  },
});

/** How much a folder holds in total (all levels), for the delete confirmation. */
export const folderStats = query({
  args: { id: v.id("driveFolders") },
  returns: v.object({ folders: v.number(), files: v.number(), truncated: v.boolean() }),
  handler: async (ctx, args) => {
    let folders = 0;
    let files = 0;
    let budget = STATS_BUDGET;
    const queue: Id<"driveFolders">[] = [args.id];
    while (queue.length > 0 && budget > 0) {
      const id = queue.shift()!;
      const fileDocs = await ctx.db
        .query("driveFiles")
        .withIndex("by_folderId", (q) => q.eq("folderId", id))
        .take(budget);
      files += fileDocs.length;
      budget -= fileDocs.length;
      if (budget <= 0) break;
      const subs = await ctx.db
        .query("driveFolders")
        .withIndex("by_parentId_and_name", (q) => q.eq("parentId", id))
        .take(budget);
      folders += subs.length;
      budget -= subs.length;
      for (const s of subs) queue.push(s._id);
    }
    return { folders, files, truncated: budget <= 0 };
  },
});

// ---------------------------------------------------------------- folders

export const createFolder = mutation({
  args: {
    name: v.string(),
    parentId: v.optional(v.id("driveFolders")),
    createdById: v.id("people"),
    /** On a name clash pick "Name (2)", "Name (3)"… instead of failing (folder uploads). */
    autoRename: v.optional(v.boolean()),
  },
  returns: v.id("driveFolders"),
  handler: async (ctx, args) => {
    let name = cleanName(args.name, "Folder");
    if (args.parentId) await requireFolder(ctx, args.parentId);
    await requirePerson(ctx, args.createdById);
    if (await folderNamed(ctx, args.parentId, name)) {
      if (!args.autoRename) throw new Error(`A folder named "${name}" already exists here`);
      const base = name.slice(0, MAX_NAME - 8);
      for (let i = 2; ; i++) {
        const candidate = `${base} (${i})`;
        if (!(await folderNamed(ctx, args.parentId, candidate))) {
          name = candidate;
          break;
        }
        if (i > 200) throw new Error(`A folder named "${name}" already exists here`);
      }
    }
    const id = await ctx.db.insert("driveFolders", {
      name,
      parentId: args.parentId,
      createdById: args.createdById,
      itemCount: 0,
    });
    await bumpCount(ctx, args.parentId, 1);
    return id;
  },
});

export const renameFolder = mutation({
  args: { id: v.id("driveFolders"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const folder = await ctx.db.get("driveFolders", args.id);
    if (!folder) throw new Error("That folder no longer exists");
    const name = cleanName(args.name, "Folder");
    if (name === folder.name) return null;
    const clash = await folderNamed(ctx, folder.parentId, name);
    if (clash && clash._id !== folder._id) {
      throw new Error(`A folder named "${name}" already exists here`);
    }
    await ctx.db.patch("driveFolders", args.id, { name });
    return null;
  },
});

export const moveFolder = mutation({
  args: { id: v.id("driveFolders"), parentId: v.optional(v.id("driveFolders")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const folder = await ctx.db.get("driveFolders", args.id);
    if (!folder) throw new Error("That folder no longer exists");
    if (folder.parentId === args.parentId) return null;
    if (args.parentId) {
      const chain = await requireFolder(ctx, args.parentId);
      if (chain.some((f) => f._id === folder._id)) {
        throw new Error("A folder can't be moved into itself or one of its subfolders");
      }
    }
    if (await folderNamed(ctx, args.parentId, folder.name)) {
      throw new Error(`A folder named "${folder.name}" already exists there`);
    }
    await ctx.db.patch("driveFolders", args.id, { parentId: args.parentId });
    await bumpCount(ctx, folder.parentId, -1);
    await bumpCount(ctx, args.parentId, 1);
    return null;
  },
});

/**
 * Deletes a folder and everything inside it. The folder vanishes from listings right away;
 * its contents (and their stored objects) are removed by `purge` in the background.
 */
export const removeFolder = mutation({
  args: { id: v.id("driveFolders") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const folder = await ctx.db.get("driveFolders", args.id);
    if (!folder) return null;
    await ctx.db.delete("driveFolders", args.id);
    await bumpCount(ctx, folder.parentId, -1);
    await ctx.scheduler.runAfter(0, internal.drive.purge, { folderId: args.id });
    return null;
  },
});

/**
 * Deletes the contents of an already-deleted folder in batches: its files (rows + objects)
 * and its subfolders, each of which gets its own `purge`. Re-schedules itself until empty.
 */
export const purge = internalMutation({
  args: { folderId: v.id("driveFolders") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const fileDocs = await ctx.db
      .query("driveFiles")
      .withIndex("by_folderId", (q) => q.eq("folderId", args.folderId))
      .take(PURGE_BATCH);
    for (const f of fileDocs) await ctx.db.delete("driveFiles", f._id);
    await deleteFiles(
      ctx,
      fileDocs.map((f) => f.fileId),
    );

    const budget = PURGE_BATCH - fileDocs.length;
    let subCount = 0;
    if (budget > 0) {
      const subs = await ctx.db
        .query("driveFolders")
        .withIndex("by_parentId_and_name", (q) => q.eq("parentId", args.folderId))
        .take(budget);
      subCount = subs.length;
      for (const s of subs) {
        await ctx.db.delete("driveFolders", s._id);
        await ctx.scheduler.runAfter(0, internal.drive.purge, { folderId: s._id });
      }
    }

    const done = fileDocs.length < PURGE_BATCH && subCount < budget;
    if (!done) await ctx.scheduler.runAfter(0, internal.drive.purge, { folderId: args.folderId });
    return null;
  },
});

// ---------------------------------------------------------------- files

/** Puts an uploaded (finalized) file into the Drive. */
export const addFile = mutation({
  args: {
    fileId: v.id("files"),
    name: v.string(),
    folderId: v.optional(v.id("driveFolders")),
    createdById: v.id("people"),
  },
  returns: v.id("driveFiles"),
  handler: async (ctx, args) => {
    const file = await ctx.db.get("files", args.fileId);
    if (!file) throw new Error("The upload was not found");
    if (parseObjectKey(file.key)?.area !== "drive") {
      throw new Error("This file wasn't uploaded to the Drive");
    }
    const used = await ctx.db
      .query("driveFiles")
      .withIndex("by_fileId", (q) => q.eq("fileId", args.fileId))
      .first();
    if (used) throw new Error("This upload is already in the Drive");
    if (args.folderId) await requireFolder(ctx, args.folderId);
    await requirePerson(ctx, args.createdById);
    const name = cleanName(args.name, "File");
    const id = await ctx.db.insert("driveFiles", {
      name,
      folderId: args.folderId,
      fileId: args.fileId,
      createdById: args.createdById,
    });
    await bumpCount(ctx, args.folderId, 1);
    return id;
  },
});

/**
 * Deletes a Drive upload that never made it into the Drive (e.g. its folder was deleted while
 * it uploaded). Does nothing for files that are in use.
 */
export const discardUpload = mutation({
  args: { fileId: v.id("files") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const file = await ctx.db.get("files", args.fileId);
    if (!file || parseObjectKey(file.key)?.area !== "drive") return null;
    const used = await ctx.db
      .query("driveFiles")
      .withIndex("by_fileId", (q) => q.eq("fileId", args.fileId))
      .first();
    if (used) return null;
    await deleteFiles(ctx, [args.fileId]);
    return null;
  },
});

export const renameFile = mutation({
  args: { id: v.id("driveFiles"), name: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get("driveFiles", args.id);
    if (!row) throw new Error("That file no longer exists");
    const name = cleanName(args.name, "File");
    if (name === row.name) return null;
    await ctx.db.patch("driveFiles", args.id, { name });
    // Downloads use the stored filename: keep it in step with the Drive name.
    if (await ctx.db.get("files", row.fileId)) {
      await ctx.db.patch("files", row.fileId, { name });
    }
    return null;
  },
});

export const moveFile = mutation({
  args: { id: v.id("driveFiles"), folderId: v.optional(v.id("driveFolders")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get("driveFiles", args.id);
    if (!row) throw new Error("That file no longer exists");
    if (row.folderId === args.folderId) return null;
    if (args.folderId) await requireFolder(ctx, args.folderId);
    await ctx.db.patch("driveFiles", args.id, { folderId: args.folderId });
    await bumpCount(ctx, row.folderId, -1);
    await bumpCount(ctx, args.folderId, 1);
    return null;
  },
});

/** Deletes a file from the Drive, and its stored object. */
export const removeFile = mutation({
  args: { id: v.id("driveFiles") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get("driveFiles", args.id);
    if (!row) return null;
    await ctx.db.delete("driveFiles", args.id);
    await deleteFiles(ctx, [row.fileId]);
    await bumpCount(ctx, row.folderId, -1);
    return null;
  },
});
