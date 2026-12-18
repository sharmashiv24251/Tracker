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
);

export const unfurlStatus = v.union(
  v.literal("pending"),
  v.literal("done"),
  v.literal("failed"),
);

export const notificationKind = v.union(v.literal("mention"), v.literal("comment"));

export const whiteboardKind = v.union(
  v.literal("sticky"),
  v.literal("text"),
  v.literal("image"),
  v.literal("stroke"),
);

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
    attachmentIds: v.optional(v.array(v.id("_storage"))),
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
    storageId: v.optional(v.id("_storage")),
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
    thumbnailStorageId: v.optional(v.id("_storage")),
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
    attachmentIds: v.optional(v.array(v.id("_storage"))),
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
    storageId: v.optional(v.id("_storage")),
    points: v.optional(v.array(v.number())),
    strokeWidth: v.optional(v.number()),
    authorId: v.optional(v.id("people")),
  }),
});
