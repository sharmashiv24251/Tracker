"use client";

import { useDraggable } from "@dnd-kit/core";
import { useMutation } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { Paperclip, ListChecks, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { TaskSpace } from "@/lib/status";
import { CampaignLabel } from "./content/campaigns/CampaignPicker";
import { Avatar } from "./ui/Avatar";
import { ProjectIcon } from "./ui/ProjectIcon";

type TaskListItem = FunctionReturnType<typeof api.tasks.list>[number];

export function TaskCard({
  task,
  onClick,
  space = "coding",
}: {
  space?: TaskSpace;
  task: TaskListItem;
  onClick: () => void;
}) {
  const removeTask = useMutation(api.tasks.remove);
  // The Board's DragOverlay renders the moving copy, so the original card stays in place
  // (dimmed). Translating it would push it outside its column's scroll area.
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: task._id,
  });

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    void removeTask({ id: task._id });
  };

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={onClick}
      style={{
        opacity: isDragging ? 0.3 : 1,
      }}
      className="card-shadow group cursor-pointer touch-none rounded-xl border border-border bg-surface p-3.5 transition-colors hover:border-border-strong"
    >
      {task.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={task.coverUrl}
          alt=""
          className="mb-2.5 h-28 w-full rounded-lg object-cover"
        />
      )}

      {space === "content" ? (
        <div className="mb-1.5 flex min-w-0">
          <CampaignLabel campaign={task.campaign} project={task.campaignProject} />
        </div>
      ) : (
        task.project && (
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted">
            <ProjectIcon name={task.project.name} color={task.project.color} size="xs" />
            {task.project.name}
          </div>
        )
      )}

      {task.title ? (
        <div className="text-[13px] font-medium leading-snug text-foreground">{task.title}</div>
      ) : (
        // A photo-only task: the cover already says it all.
        !task.coverUrl && (
          <div className="text-[13px] font-medium leading-snug text-muted">Untitled</div>
        )
      )}

      {task.description && (
        <div className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-muted">
          {task.description}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-3 text-[11px] text-muted">
          {task.subtaskTotal > 0 && (
            <span className="inline-flex items-center gap-1">
              <ListChecks size={12} />
              {task.subtaskDone}/{task.subtaskTotal}
            </span>
          )}
          {task.attachmentCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <Paperclip size={12} />
              {task.attachmentCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDelete}
            onPointerDown={(e) => e.stopPropagation()}
            title="Delete task"
            aria-label="Delete task"
            className="rounded-md p-1 text-muted opacity-0 transition-all hover:bg-danger-soft hover:text-danger group-hover:opacity-100 focus:opacity-100"
          >
            <Trash2 size={13} />
          </button>
          {task.assignee && <Avatar name={task.assignee.name} size="xs" />}
        </div>
      </div>
    </div>
  );
}
