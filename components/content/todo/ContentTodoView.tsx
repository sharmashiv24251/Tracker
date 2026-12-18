"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { ContentFilter, matchesFilter } from "@/lib/content";
import { useNav } from "@/lib/nav";
import { Status } from "@/lib/status";
import { Board } from "@/components/Board";
import { MobileTaskList } from "@/components/MobileTaskList";
import { TaskModal } from "@/components/TaskModal";
import { Placement } from "@/components/content/projects/PlacementPicker";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";

/** The Content space's to-do board: To do · Working · Done · Archive, filtered by project. */
export function ContentTodoView({ filter }: { filter: ContentFilter }) {
  const nav = useNav();
  // Same args as Board's optimistic update, so drag-and-drop moves stay instant.
  const tasks = useQuery(api.tasks.list, { space: "content" });
  const people = useQuery(api.people.list) ?? [];

  const [selectedAssigneeId, setSelectedAssigneeId] = useState<Id<"people"> | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<Id<"tasks"> | null>(null);
  const [defaultStatus, setDefaultStatus] = useState<Status>("todo");

  const filteredTasks = useMemo(() => {
    if (!tasks) return [];
    return tasks
      .filter((task) => {
        if (!matchesFilter(task, filter)) return false;
        if (selectedAssigneeId && task.assigneeId !== selectedAssigneeId) return false;
        return true;
      })
      // Content has no "On Hold": show any stray one under "To do" (display only, no write).
      .map((task) => (task.status === "on_hold" ? { ...task, status: "todo" as const } : task));
  }, [tasks, filter, selectedAssigneeId]);

  // New tasks land where the user is looking: the filtered project / channel, else Unsorted.
  const defaultPlacement: Placement =
    filter.projectId === null || filter.projectId === "unsorted"
      ? { projectId: null, channelId: null }
      : { projectId: filter.projectId, channelId: filter.channelId };

  // A task requested through navigation (e.g. a notification) takes precedence.
  const navTaskId =
    nav.space === "content" && nav.contentTab === "todo" ? nav.taskId : null;

  const openNewTask = (status: Status = "todo") => {
    if (nav.taskId) nav.go({ taskId: null });
    setActiveTaskId(null);
    setDefaultStatus(status);
    setTaskModalOpen(true);
  };

  const openTask = (id: Id<"tasks">) => {
    if (nav.taskId) nav.go({ taskId: null });
    setActiveTaskId(id);
    setTaskModalOpen(true);
  };

  const closeTask = () => {
    setTaskModalOpen(false);
    if (nav.taskId) nav.go({ taskId: null });
  };

  const modalOpen = taskModalOpen || navTaskId !== null;
  const modalTaskId = navTaskId ?? activeTaskId;

  return (
    <div className="flex flex-1 flex-col md:min-h-0">
      <div className="flex shrink-0 items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto no-scrollbar py-0.5">
          <div className="flex shrink-0 items-center -space-x-1.5 pl-0.5">
            {people.map((person) => (
              <button
                key={person._id}
                type="button"
                onClick={() =>
                  setSelectedAssigneeId(selectedAssigneeId === person._id ? null : person._id)
                }
                title={person.name}
                aria-pressed={selectedAssigneeId === person._id}
                className={`rounded-full transition-all ${
                  selectedAssigneeId && selectedAssigneeId !== person._id
                    ? "opacity-40 hover:opacity-80"
                    : "opacity-100"
                } ${selectedAssigneeId === person._id ? "ring-2 ring-accent ring-offset-2 ring-offset-background" : ""}`}
              >
                <Avatar name={person.name} size="sm" />
              </button>
            ))}
          </div>
          {tasks !== undefined && (
            <span className="shrink-0 font-mono text-[11.5px] text-muted">
              {filteredTasks.length} {filteredTasks.length === 1 ? "task" : "tasks"}
            </span>
          )}
        </div>

        <Button variant="primary" size="sm" onClick={() => openNewTask()}>
          <Plus size={14} />
          <span>Task</span>
        </Button>
      </div>

      <main className="flex flex-1 flex-col pt-1 md:min-h-0 md:pt-4">
        {tasks === undefined ? (
          <div className="flex flex-1 items-center justify-center py-16 text-[13px] text-muted">
            Loading…
          </div>
        ) : (
          <>
            {/* Desktop: kanban board with drag and drop */}
            <div className="hidden min-h-0 flex-1 flex-col md:flex">
              <Board
                space="content"
                tasks={filteredTasks}
                onTaskClick={openTask}
                onAddTask={openNewTask}
              />
            </div>

            {/* Mobile: list. The Content toolbar scrolls away, so the status row sticks
                right under the 57px top bar. */}
            <div className="flex flex-1 flex-col md:hidden">
              <MobileTaskList
                space="content"
                stickyTopClassName="top-[57px]"
                tasks={filteredTasks}
                onTaskClick={openTask}
                onAddTask={openNewTask}
              />
            </div>
          </>
        )}
      </main>

      <TaskModal
        open={modalOpen}
        onClose={closeTask}
        taskId={modalTaskId}
        defaultStatus={defaultStatus}
        space="content"
        defaultPlacement={defaultPlacement}
      />
    </div>
  );
}
