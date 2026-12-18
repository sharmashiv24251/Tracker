"use client";

import { useDroppable } from "@dnd-kit/core";
import { FunctionReturnType } from "convex/server";
import { Archive, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { ARCHIVED_STATUS, STATUS_CONFIG, Status, TaskSpace, statusLabel } from "@/lib/status";
import { TaskCard } from "./TaskCard";
import { StatusDot } from "./StatusBadge";

type TaskListItem = FunctionReturnType<typeof api.tasks.list>[number];

export function Column({
  status,
  tasks,
  onTaskClick,
  onAddTask,
  space = "coding",
}: {
  space?: TaskSpace;
  status: Status;
  tasks: TaskListItem[];
  onTaskClick: (id: TaskListItem["_id"]) => void;
  onAddTask: (status: Status) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const config = STATUS_CONFIG[status];
  const label = statusLabel(status, space);
  const isArchive = status === ARCHIVED_STATUS;

  return (
    <div className="flex min-h-0 min-w-[264px] max-w-[340px] flex-1 basis-0 flex-col">
      {/* Header stays put; only the card list below scrolls */}
      <div className="mb-3 flex h-6 shrink-0 items-center gap-2 px-1">
        {isArchive ? (
          <Archive size={13} className="shrink-0" style={{ color: config.colorVar }} />
        ) : (
          <StatusDot status={status} />
        )}
        <h2
          className={`font-heading text-[14px] font-bold tracking-tight [font-stretch:110%] ${isArchive ? "text-muted-strong" : "text-foreground"}`}
        >
          {label}
        </h2>
        <span className="font-mono text-[11px] tabular-nums text-muted">{tasks.length}</span>
        {!isArchive && (
          <button
            onClick={() => onAddTask(status)}
            className="ml-auto rounded-md p-1 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            aria-label={`Add task to ${label}`}
          >
            <Plus size={14} />
          </button>
        )}
      </div>
      <div
        ref={setNodeRef}
        className={`column-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto *:shrink-0 rounded-xl border p-1.5 transition-colors ${
          isOver ? "border-accent/40 bg-accent-soft/40" : "border-transparent"
        } ${isArchive && !isOver ? "bg-surface-hover/30" : ""}`}
      >
        {tasks.map((task) => (
          <TaskCard key={task._id} task={task} space={space} onClick={() => onTaskClick(task._id)} />
        ))}
        {tasks.length === 0 && (
          <div className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[12px] text-muted">
            {isArchive ? "drag finished tasks here to rest" : "all quiet. suspiciously."}
          </div>
        )}
      </div>
    </div>
  );
}
