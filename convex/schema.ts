import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const taskStatus = v.union(
  v.literal("todo"),
  v.literal("in_progress"),
  v.literal("done"),
  v.literal("on_hold"),
  v.literal("archived"),
);

export const spaceValidator = v.union(v.literal("coding"), v.literal("content"));

export const referenceKind = v.union(
  v.literal("link"),
  v.literal("image"),
  v.literal("video"),
  // Any other uploaded file (PDF, ZIP…).
  v.literal("file"),
);

export const unfurlStatus = v.union(
  v.literal("pending"),
  v.literal("done"),
  v.literal("failed"),
);

export const notificationKind = v.union(v.literal("mention"), v.literal("comment"));

/**
 * A stored file: a row in `files` (Google Cloud Storage object), or — until the legacy data is
 * migrated (phase 1) — a Convex `_storage` id.
 */
export const fileRef = v.union(v.id("_storage"), v.id("files"));

export const whiteboardKind = v.union(
  v.literal("sticky"),
  v.literal("text"),
  v.literal("image"),
  v.literal("stroke"),
);

/** A tool used in a recipe and what it was used for ("Claude" / "wrote the prompt"). */
export const recipeTool = v.object({ name: v.string(), use: v.optional(v.string()) });

/** One generation setting of a recipe ("Aspect ratio" / "3:4"). */
export const recipeSetting = v.object({ label: v.string(), value: v.string() });

export default defineSchema({
  projects: defineTable({
    name: v.string(),
    color: v.string(),
  }).index("by_name", ["name"]),

  people: defineTable({
    name: v.string(),
  }).index("by_name", ["name"]),

  campaigns: defineTable({
    name: v.string(),
    color: v.string(),
  }).index("by_name", ["name"]),

  campaignProjects: defineTable({
    campaignId: v.id("campaigns"),
    name: v.string(),
  }).index("by_campaignId", ["campaignId"]),

  tasks: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    status: taskStatus,
    // Required for coding tasks only; content tasks never set it.
    projectId: v.optional(v.id("projects")),
    assigneeId: v.optional(v.id("people")),
    attachmentIds: v.optional(v.array(fileRef)),
    // Missing === "coding" (tasks created before spaces existed).
    space: v.optional(spaceValidator),
    // Content only; missing === unsorted.
    campaignId: v.optional(v.id("campaigns")),
    campaignProjectId: v.optional(v.id("campaignProjects")),
    createdById: v.optional(v.id("people")),
  })
    .index("by_project", ["projectId"])
    .index("by_status", ["status"])
    .index("by_assignee", ["assigneeId"])
    .index("by_space", ["space"])
    .index("by_campaignId", ["campaignId"])
    .index("by_campaignProjectId", ["campaignProjectId"]),

  subtasks: defineTable({
    taskId: v.id("tasks"),
    text: v.string(),
    assigneeId: v.optional(v.id("people")),
    done: v.boolean(),
  }).index("by_task", ["taskId"]),

  references: defineTable({
    kind: referenceKind,
    url: v.optional(v.string()),
    provider: v.optional(v.string()),
    storageId: v.optional(fileRef),
    mimeType: v.optional(v.string()),
    title: v.optional(v.string()),
    note: v.optional(v.string()),
    campaignId: v.optional(v.id("campaigns")),
    campaignProjectId: v.optional(v.id("campaignProjects")),
    addedById: v.optional(v.id("people")),
    unfurlStatus: v.optional(unfurlStatus),
    siteName: v.optional(v.string()),
    authorName: v.optional(v.string()),
    description: v.optional(v.string()),
    thumbnailUrl: v.optional(v.string()),
    thumbnailStorageId: v.optional(fileRef),
    commentCount: v.optional(v.number()),
  })
    .index("by_campaignId", ["campaignId"])
    .index("by_campaignProjectId", ["campaignProjectId"]),

  comments: defineTable({
    referenceId: v.optional(v.id("references")),
    taskId: v.optional(v.id("tasks")),
    authorId: v.id("people"),
    body: v.string(),
    mentionIds: v.array(v.id("people")),
    attachmentIds: v.optional(v.array(fileRef)),
  })
    .index("by_referenceId", ["referenceId"])
    .index("by_taskId", ["taskId"]),

  notifications: defineTable({
    recipientId: v.id("people"),
    actorId: v.id("people"),
    kind: notificationKind,
    referenceId: v.optional(v.id("references")),
    taskId: v.optional(v.id("tasks")),
    commentId: v.optional(v.id("comments")),
    excerpt: v.string(),
    read: v.boolean(),
  })
    .index("by_recipientId", ["recipientId"])
    .index("by_recipientId_and_read", ["recipientId", "read"])
    .index("by_commentId", ["commentId"]),

  // Files stored in the Google Cloud Storage bucket. Objects are public by exact URL; keys are
  // unguessable (`<area>/<yyyy>/<mm>/<uuid>.<ext>`, preview `<…>/<uuid>.preview.webp`).
  files: defineTable({
    key: v.string(),
    previewKey: v.optional(v.string()),
    contentType: v.string(),
    size: v.number(),
    // Original filename, used for downloads.
    name: v.optional(v.string()),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
    uploadedById: v.optional(v.id("people")),
  }).index("by_key", ["key"]),

  whiteboardItems: defineTable({
    kind: whiteboardKind,
    x: v.number(),
    y: v.number(),
    w: v.number(),
    h: v.number(),
    z: v.number(),
    text: v.optional(v.string()),
    color: v.optional(v.string()),
    fontSize: v.optional(v.number()),
    storageId: v.optional(fileRef),
    points: v.optional(v.array(v.number())),
    strokeWidth: v.optional(v.number()),
    authorId: v.optional(v.id("people")),
  }),

  // Drive: a shared folder tree. A missing `parentId` is the Drive root. `itemCount` is the
  // number of direct children (folders + files), kept up to date by convex/drive.ts.
  driveFolders: defineTable({
    name: v.string(),
    parentId: v.optional(v.id("driveFolders")),
    createdById: v.optional(v.id("people")),
    itemCount: v.number(),
  })
    .index("by_parentId_and_name", ["parentId", "name"])
    .searchIndex("search_name", { searchField: "name" }),

  // A file in the Drive (missing `folderId` = root). The bytes are a `files` row in area "drive".
  driveFiles: defineTable({
    name: v.string(),
    folderId: v.optional(v.id("driveFolders")),
    fileId: v.id("files"),
    createdById: v.optional(v.id("people")),
  })
    .index("by_folderId", ["folderId"])
    .index("by_fileId", ["fileId"])
    .searchIndex("search_name", { searchField: "name" }),

  // Recipes: how a result we were happy with was made, so anyone can make it again. Every list
  // is short and capped in convex/recipes.ts. `resultIds[0]` is the cover.
  recipes: defineTable({
    title: v.string(),
    summary: v.optional(v.string()),
    resultIds: v.array(fileRef),
    tools: v.array(recipeTool),
    model: v.optional(v.string()),
    modelId: v.optional(v.string()),
    settings: v.array(recipeSetting),
    // What went in besides the prompt (reference images, attachments…).
    inputs: v.optional(v.string()),
    prompt: v.optional(v.string()),
    steps: v.array(v.string()),
    notes: v.optional(v.string()),
    addedById: v.optional(v.id("people")),
  }),
});
