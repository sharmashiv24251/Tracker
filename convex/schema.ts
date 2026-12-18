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

/** Where a project stands, shown as a badge on its page. */
export const projectPageStatus = v.union(
  v.literal("active"),
  v.literal("building"),
  v.literal("paused"),
  v.literal("archived"),
);

/** A link on a project page (website, repo, dashboard…). */
export const projectLink = v.object({ label: v.string(), url: v.string() });

/** A one-line fact ("Where it runs" / "GCP VM in London"). */
export const projectFact = v.object({ label: v.string(), value: v.string() });

/** A third-party service the project depends on and what for. */
export const projectService = v.object({ name: v.string(), use: v.optional(v.string()) });

/** A piece of work under a project (a client site, a sub-product…). */
export const projectWork = v.object({
  name: v.string(),
  what: v.optional(v.string()),
  url: v.optional(v.string()),
  status: v.optional(v.string()),
});

/** A free-form section of a project page. `body` is light Markdown. */
export const projectSection = v.object({ title: v.string(), body: v.string() });

export default defineSchema({
  // A project: the one shared entity everything hangs off. Software tasks, content to-dos,
  // references and channels all point at it, and its page (the optional fields below) says
  // what it is, so a new teammate or an agent can pick it up. Page lists are capped in
  // convex/projects.ts. `order` sorts the Projects space (missing = after the ordered ones).
  projects: defineTable({
    name: v.string(),
    color: v.string(),
    tagline: v.optional(v.string()),
    kind: v.optional(v.string()),
    status: v.optional(projectPageStatus),
    summary: v.optional(v.string()),
    links: v.optional(v.array(projectLink)),
    facts: v.optional(v.array(projectFact)),
    stack: v.optional(v.array(v.string())),
    services: v.optional(v.array(projectService)),
    work: v.optional(v.array(projectWork)),
    sections: v.optional(v.array(projectSection)),
    order: v.optional(v.number()),
    updatedById: v.optional(v.id("people")),
    updatedAt: v.optional(v.number()),
  })
    .index("by_name", ["name"])
    .index("by_order", ["order"]),

  // Where content for a project goes out ("Instagram", "X content", "Ads"…).
  channels: defineTable({
    projectId: v.id("projects"),
    name: v.string(),
  }).index("by_projectId", ["projectId"]),

  people: defineTable({
    name: v.string(),
  }).index("by_name", ["name"]),

  // LEGACY (before projects were shared): content was filed under campaigns › campaign
  // projects. Kept only so the previously deployed frontend keeps working; every campaign is
  // linked to its project (`projectId`) and every campaign project to its channel
  // (`channelId`) by convex/migrations.ts `unifyProjects`. Remove once that frontend is gone.
  campaigns: defineTable({
    name: v.string(),
    color: v.string(),
    projectId: v.optional(v.id("projects")),
  }).index("by_name", ["name"]),

  campaignProjects: defineTable({
    campaignId: v.id("campaigns"),
    name: v.string(),
    channelId: v.optional(v.id("channels")),
  }).index("by_campaignId", ["campaignId"]),

  tasks: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    status: taskStatus,
    // Required for software (coding) tasks; optional for content to-dos (missing = unsorted).
    projectId: v.optional(v.id("projects")),
    // Content only: the project's channel.
    channelId: v.optional(v.id("channels")),
    assigneeId: v.optional(v.id("people")),
    attachmentIds: v.optional(v.array(fileRef)),
    // Missing === "coding" (tasks created before spaces existed).
    space: v.optional(spaceValidator),
    // LEGACY placement (see `campaigns`); new code reads projectId / channelId.
    campaignId: v.optional(v.id("campaigns")),
    campaignProjectId: v.optional(v.id("campaignProjects")),
    createdById: v.optional(v.id("people")),
  })
    .index("by_channelId", ["channelId"])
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
    // Missing = unsorted. `channelId` always belongs to `projectId`.
    projectId: v.optional(v.id("projects")),
    channelId: v.optional(v.id("channels")),
    // LEGACY placement (see `campaigns`).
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
    .index("by_projectId", ["projectId"])
    .index("by_channelId", ["channelId"])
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
