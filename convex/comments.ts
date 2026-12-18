import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { Id } from "./_generated/dataModel";
import { fileRef } from "./schema";
import { assertFilesExist, resolveFile, resolveFiles } from "./fileRefs";
import { extractMentionIds } from "../lib/mentions";
import {
  PersonSummary,
  deleteComment,
  excerptOf,
  personSummary,
} from "./helpers";

const MAX_BODY = 5000;
const MAX_ATTACHMENTS = 8;

function attachmentsExcerpt(count: number, allImages: boolean): string {
  if (allImages) return count === 1 ? "Sent an image" : `Sent ${count} images`;
  return count === 1 ? "Sent a file" : `Sent ${count} files`;
}

export const list = query({
  args: {
    referenceId: v.optional(v.id("references")),
    taskId: v.optional(v.id("tasks")),
  },
  handler: async (ctx, args) => {
    const referenceId = args.referenceId;
    const taskId = args.taskId;
    const comments = referenceId
      ? await ctx.db
          .query("comments")
          .withIndex("by_referenceId", (q) => q.eq("referenceId", referenceId))
          .order("asc")
          .take(500)
      : taskId
        ? await ctx.db
            .query("comments")
            .withIndex("by_taskId", (q) => q.eq("taskId", taskId))
            .order("asc")
            .take(500)
        : [];
    const authors = new Map<Id<"people">, PersonSummary | null>();
    const result = [];
    for (const comment of comments) {
      if (!authors.has(comment.authorId)) {
        authors.set(comment.authorId, personSummary(await ctx.db.get("people", comment.authorId)));
      }
      const attachments = await resolveFiles(ctx, comment.attachmentIds);
      result.push({ ...comment, author: authors.get(comment.authorId) ?? null, attachments });
    }
    return result;
  },
});

export const add = mutation({
  args: {
    referenceId: v.optional(v.id("references")),
    taskId: v.optional(v.id("tasks")),
    authorId: v.id("people"),
    body: v.string(),
    attachmentIds: v.optional(v.array(fileRef)),
  },
  handler: async (ctx, args) => {
    if (Boolean(args.referenceId) === Boolean(args.taskId)) {
      throw new Error("A comment needs exactly one target");
    }
    const body = args.body.trim();
    const attachmentIds = [...new Set(args.attachmentIds ?? [])];
    if (!body && attachmentIds.length === 0) throw new Error("Comment is empty");
    if (attachmentIds.length > MAX_ATTACHMENTS) {
      throw new Error(`At most ${MAX_ATTACHMENTS} attachments per comment`);
    }
    await assertFilesExist(ctx, attachmentIds);
    if (body.length > MAX_BODY) throw new Error("Comment is too long");
    const author = await ctx.db.get("people", args.authorId);
    if (!author) throw new Error("Person not found");

    // Who else cares about this target (besides mentioned people).
    const watchers: Id<"people">[] = [];
    if (args.referenceId) {
      const ref = await ctx.db.get("references", args.referenceId);
      if (!ref) throw new Error("Reference not found");
      if (ref.addedById) watchers.push(ref.addedById);
      await ctx.db.patch("references", ref._id, { commentCount: (ref.commentCount ?? 0) + 1 });
    } else if (args.taskId) {
      const task = await ctx.db.get("tasks", args.taskId);
      if (!task) throw new Error("Task not found");
      if (task.assigneeId) watchers.push(task.assigneeId);
      if (task.createdById) watchers.push(task.createdById);
    }

    const people = await ctx.db.query("people").withIndex("by_name").take(200);
    const mentionIds = extractMentionIds(body, people);

    const commentId = await ctx.db.insert("comments", {
      referenceId: args.referenceId,
      taskId: args.taskId,
      authorId: args.authorId,
      body,
      mentionIds,
      ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
    });

    let excerpt = body ? excerptOf(body) : "";
    if (!body) {
      let allImages = true;
      for (const id of attachmentIds) {
        const file = await resolveFile(ctx, id);
        if (!file.contentType?.startsWith("image/")) allImages = false;
      }
      excerpt = attachmentsExcerpt(attachmentIds.length, allImages);
    }
    const notified = new Set<Id<"people">>([args.authorId]);
    for (const recipientId of mentionIds) {
      if (notified.has(recipientId)) continue;
      notified.add(recipientId);
      await ctx.db.insert("notifications", {
        recipientId,
        actorId: args.authorId,
        kind: "mention",
        referenceId: args.referenceId,
        taskId: args.taskId,
        commentId,
        excerpt,
        read: false,
      });
    }
    for (const recipientId of watchers) {
      if (notified.has(recipientId)) continue;
      notified.add(recipientId);
      if (!(await ctx.db.get("people", recipientId))) continue;
      await ctx.db.insert("notifications", {
        recipientId,
        actorId: args.authorId,
        kind: "comment",
        referenceId: args.referenceId,
        taskId: args.taskId,
        commentId,
        excerpt,
        read: false,
      });
    }
    return commentId;
  },
});

export const remove = mutation({
  args: { id: v.id("comments") },
  handler: async (ctx, args) => {
    const comment = await ctx.db.get("comments", args.id);
    if (!comment) return null;
    if (comment.referenceId) {
      const ref = await ctx.db.get("references", comment.referenceId);
      if (ref) {
        await ctx.db.patch("references", ref._id, {
          commentCount: Math.max(0, (ref.commentCount ?? 1) - 1),
        });
      }
    }
    await deleteComment(ctx, comment);
    return null;
  },
});
