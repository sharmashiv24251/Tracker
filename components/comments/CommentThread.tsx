"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FunctionArgs, FunctionReturnType } from "convex/server";
import { MessageSquare, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { firstName, useIdentity } from "@/lib/identity";
import { extractMentionIds } from "@/lib/mentions";
import { Avatar } from "@/components/ui/Avatar";
import { CommentImages } from "./CommentImages";
import { Composer, LocalAttachment } from "./Composer";
import type { FileRef } from "@/lib/upload";
import { RichText } from "./RichText";
import { fullTime, relativeTime, useNow } from "./time";

export type CommentTarget =
  | { kind: "reference"; id: Id<"references"> }
  | { kind: "task"; id: Id<"tasks"> };

type Comment = FunctionReturnType<typeof api.comments.list>[number];

const OPTIMISTIC_PREFIX = "optimistic:";

type ListArgs = { referenceId: Id<"references"> } | { taskId: Id<"tasks"> };

function listArgsFor(args: {
  referenceId?: Id<"references">;
  taskId?: Id<"tasks">;
}): ListArgs | null {
  if (args.referenceId) return { referenceId: args.referenceId };
  if (args.taskId) return { taskId: args.taskId };
  return null;
}

/** The comment as it will look once saved, shown while the mutation is in flight. */
function optimisticComment(
  args: {
    referenceId?: Id<"references">;
    taskId?: Id<"tasks">;
    authorId: Id<"people">;
    body: string;
    attachmentIds?: FileRef[];
  },
  people: Doc<"people">[],
  previews: ReadonlyMap<string, LocalAttachment>,
): Comment {
  const author = people.find((p) => p._id === args.authorId);
  const now = Date.now();
  return {
    _id: `${OPTIMISTIC_PREFIX}${now}-${Math.random().toString(36).slice(2)}` as Id<"comments">,
    _creationTime: now,
    referenceId: args.referenceId,
    taskId: args.taskId,
    authorId: args.authorId,
    body: args.body.trim(),
    mentionIds: extractMentionIds(args.body, people),
    author: author ? { _id: author._id, name: author.name } : null,
    attachmentIds: args.attachmentIds,
    attachments: (args.attachmentIds ?? []).map((id) => {
      const local = previews.get(id);
      return {
        id,
        url: local?.url ?? null,
        previewUrl: local?.url ?? null,
        contentType: local?.contentType ?? null,
        size: local?.size ?? null,
        name: local?.name ?? null,
        width: null,
        height: null,
      };
    }),
  };
}

/**
 * Comment thread for a reference or a task: list + composer. Self-contained and
 * width-agnostic; it never owns a scroll container, so it can sit in a modal or a side panel.
 */
export function CommentThread({
  target,
  className = "",
}: {
  target: CommentTarget;
  className?: string;
}) {
  const { me, people } = useIdentity();
  const listArgs: ListArgs =
    target.kind === "reference" ? { referenceId: target.id } : { taskId: target.id };
  const comments = useQuery(api.comments.list, listArgs);
  const now = useNow();
  const [confirmId, setConfirmId] = useState<Id<"comments"> | null>(null);

  const addMutation = useMutation(api.comments.add);
  // Built per send so the optimistic comment can show the composer's local image previews.
  const addComment = (
    args: FunctionArgs<typeof api.comments.add>,
    previews: ReadonlyMap<string, LocalAttachment>,
  ) =>
    addMutation.withOptimisticUpdate((store, a) => {
      const key = listArgsFor(a);
      if (!key) return;
      const current = store.getQuery(api.comments.list, key);
      if (current === undefined) return;
      store.setQuery(api.comments.list, key, [
        ...current,
        optimisticComment(a, people, previews),
      ]);
    })(args);

  const removeComment = useMutation(api.comments.remove).withOptimisticUpdate(
    (store, args) => {
      for (const { args: key, value } of store.getAllQueries(api.comments.list)) {
        if (!value || !value.some((c) => c._id === args.id)) continue;
        store.setQuery(
          api.comments.list,
          key,
          value.filter((c) => c._id !== args.id),
        );
      }
    },
  );

  const count = comments?.length ?? 0;

  return (
    <section aria-label="Comments" className={`flex min-w-0 flex-col gap-3 ${className}`}>
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted-strong">
        <MessageSquare size={13} className="text-muted" />
        <span>Comments</span>
        {count > 0 && <span className="tabular-nums text-muted">{count}</span>}
      </div>

      {comments === undefined ? (
        <div className="flex flex-col gap-3" aria-hidden>
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-2.5">
              <div className="size-6 shrink-0 animate-pulse rounded-full bg-surface-hover" />
              <div className="flex flex-1 flex-col gap-1.5 pt-1">
                <div className="h-2.5 w-24 animate-pulse rounded bg-surface-hover" />
                <div className="h-2.5 w-3/4 animate-pulse rounded bg-surface-hover" />
              </div>
            </div>
          ))}
        </div>
      ) : comments.length === 0 ? (
        <p className="text-[12.5px] text-muted">No comments yet.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {comments.map((comment) => {
            const pending = comment._id.startsWith(OPTIMISTIC_PREFIX);
            const mine = me !== null && comment.authorId === me._id;
            const confirming = confirmId === comment._id;
            return (
              <li
                key={comment._id}
                onMouseLeave={() => confirming && setConfirmId(null)}
                className={`group flex gap-2.5 transition-opacity ${pending ? "opacity-60" : ""}`}
              >
                {comment.author ? (
                  <Avatar name={comment.author.name} size="sm" className="ring-0" />
                ) : (
                  <div className="size-6 shrink-0 rounded-full bg-surface-hover" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`truncate text-[13px] font-medium ${
                        comment.author ? "text-foreground" : "text-muted"
                      }`}
                    >
                      {comment.author ? firstName(comment.author.name) : "Former teammate"}
                    </span>
                    <time
                      dateTime={new Date(comment._creationTime).toISOString()}
                      title={fullTime(comment._creationTime)}
                      className="shrink-0 text-[11.5px] text-muted"
                    >
                      {pending ? "sending…" : relativeTime(comment._creationTime, now)}
                    </time>
                    {mine && !pending && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirming) {
                            setConfirmId(comment._id);
                            return;
                          }
                          setConfirmId(null);
                          void removeComment({ id: comment._id });
                        }}
                        onBlur={() => confirming && setConfirmId(null)}
                        aria-label={confirming ? "Confirm delete comment" : "Delete comment"}
                        title={confirming ? "Click again to delete" : "Delete comment"}
                        className={`ml-auto inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11.5px] transition-[opacity,colors] focus-visible:opacity-100 ${
                          confirming
                            ? "bg-danger-soft font-medium text-danger opacity-100"
                            : "text-muted hover:bg-surface-hover hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                        }`}
                      >
                        <Trash2 size={12} />
                        {confirming && "Delete"}
                      </button>
                    )}
                  </div>
                  {comment.body && (
                    <div className="mt-0.5 whitespace-pre-wrap text-[13px] leading-[1.55] text-foreground [overflow-wrap:anywhere]">
                      <RichText body={comment.body} people={people} meId={me?._id} />
                    </div>
                  )}
                  {comment.attachments.length > 0 && (
                    <CommentImages images={comment.attachments} className="mt-1.5" />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {me ? (
        <Composer
          key={target.id}
          me={me}
          people={people}
          onSend={(body, attachmentIds, previews) =>
            addComment(
              {
                ...listArgs,
                authorId: me._id,
                body,
                ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
              },
              previews,
            )
          }
        />
      ) : (
        <p className="text-[12.5px] text-muted">Choose who you are to join the conversation.</p>
      )}
    </section>
  );
}
