"use client";

import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  pointerWithin,
  rectIntersection,
  CollisionDetection,
} from "@dnd-kit/core";
import { useMutation } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Status, TaskSpace, statusesFor } from "@/lib/status";
import { Column } from "./Column";
import { TaskCard } from "./TaskCard";

type TaskListItem = FunctionReturnType<typeof api.tasks.list>[number];

export function Board({
  tasks,
  onTaskClick,
  onAddTask,
  space = "coding",
}: {
  /** Which board this is; must match the `space` arg the parent passed to `tasks.list`. */
  space?: TaskSpace;
  tasks: TaskListItem[];
  onTaskClick: (id: Id<"tasks">) => void;
  onAddTask: (status: Status) => void;
}) {
  // Optimistically move the card in the local query cache so it doesn't snap back
  // while the mutation is in flight; Convex rolls this back automatically on error
  // and drops it once the server result arrives.
  const updateTask = useMutation(api.tasks.update).withOptimisticUpdate((localStore, args) => {
    const { id, status } = args;
    if (status === undefined) return;
    const list = localStore.getQuery(api.tasks.list, { space });
    if (list === undefined) return;
    localStore.setQuery(
      api.tasks.list,
      { space },
      list.map((t) => (t._id === id ? { ...t, status } : t)),
    );
  });
  const [activeTask, setActiveTask] = useState<TaskListItem | null>(null);
  const [activeWidth, setActiveWidth] = useState<number | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );

  const statuses = statusesFor(space);
  const byStatus = (status: Status) => tasks.filter((t) => t.status === status);

  // Prioritize pointer location for drop target detection, fallback to bounding box
  const collisionDetection: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);
    if (pointerCollisions.length > 0) {
      return pointerCollisions;
    }
    return rectIntersection(args);
  };

  function handleDragStart(event: DragStartEvent) {
    const task = tasks.find((t) => t._id === event.active.id);
    setActiveTask(task ?? null);
    setActiveWidth(event.active.rect.current.initial?.width ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null);
    const { active, over } = event;
    if (!over) return;

    const newStatus = over.id as Status;
    if (!statuses.includes(newStatus)) return;

    const taskId = active.id as Id<"tasks">;
    const task = tasks.find((t) => t._id === taskId);
    if (!task || task.status === newStatus) return;

    updateTask({ id: taskId, status: newStatus }).catch((err) => {
      console.error("Failed to update task status:", err);
    });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveTask(null)}
    >
      {/* Fills the height left under the header; columns scroll on their own and the
          board scrolls sideways when the columns don't fit at a readable width. */}
      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto px-6 pb-4">
        {statuses.map((status) => (
          <Column
            key={status}
            space={space}
            status={status}
            tasks={byStatus(status)}
            onTaskClick={onTaskClick}
            onAddTask={onAddTask}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 150, easing: "cubic-bezier(0.18, 0.67, 0.6, 1.22)" }}>
        {activeTask && (
          <div
            className="rotate-[2.5deg] scale-[1.03] cursor-grabbing pointer-events-none rounded-xl shadow-2xl shadow-black/50 ring-1 ring-accent/50"
            style={{ width: activeWidth ?? 288 }}
          >
            <TaskCard task={activeTask} space={space} onClick={() => {}} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
