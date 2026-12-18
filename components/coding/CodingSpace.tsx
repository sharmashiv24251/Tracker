"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { FolderKanban, Plus, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Status } from "@/lib/status";
import { useNav } from "@/lib/nav";
import { Board } from "@/components/Board";
import { MobileTaskList } from "@/components/MobileTaskList";
import { TaskModal } from "@/components/TaskModal";
import { ProjectsModal } from "@/components/ProjectsModal";
import { PeopleModal } from "@/components/PeopleModal";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ProjectIcon } from "@/components/ui/ProjectIcon";

/** The coding task board: project / assignee filters, desktop board and mobile list. */
export function CodingSpace() {
  const nav = useNav();
  // Same args as Board's optimistic update, so drag-and-drop moves stay instant.
  const tasks = useQuery(api.tasks.list, { space: "coding" });
  const projects = useQuery(api.projects.list) ?? [];
  const people = useQuery(api.people.list) ?? [];

  const selectedProjectId = nav.softwareProjectId;
  const setSelectedProjectId = (id: Id<"projects"> | null) => nav.go({ softwareProjectId: id });
  const [selectedAssigneeId, setSelectedAssigneeId] = useState<Id<"people"> | null>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<Id<"tasks"> | null>(null);
  const [defaultStatus, setDefaultStatus] = useState<Status>("todo");

  const [projectsOpen, setProjectsOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);

  const filteredTasks = useMemo(() => {
    if (!tasks) return [];
    return tasks.filter((task) => {
      if (selectedProjectId && task.projectId !== selectedProjectId) return false;
      if (selectedAssigneeId && task.assigneeId !== selectedAssigneeId) return false;
      return true;
    });
  }, [tasks, selectedProjectId, selectedAssigneeId]);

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

  // A task requested through navigation (e.g. a notification) takes precedence.
  const modalOpen = taskModalOpen || nav.taskId !== null;
  const modalTaskId = nav.taskId ?? activeTaskId;

  return (
    <div className="flex flex-1 flex-col md:min-h-0">
      {/* Toolbar. On mobile it sticks under the 57px top bar; together they are 108px tall,
          which is where MobileTaskList's own sticky status filter row sits. */}
      <div className="sticky top-[57px] z-20 flex h-[51px] shrink-0 items-center gap-2 bg-background/95 px-4 backdrop-blur-md sm:gap-3 sm:px-6 md:static md:h-auto md:bg-transparent md:pt-4 md:backdrop-blur-none">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto no-scrollbar py-0.5 sm:gap-3">
          <div className="flex shrink-0 items-center -space-x-1.5 pl-0.5">
            {people.map((person) => (
              <button
                key={person._id}
                onClick={() =>
                  setSelectedAssigneeId(selectedAssigneeId === person._id ? null : person._id)
                }
                title={person.name}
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

          <div className="h-5 w-px shrink-0 bg-border" />

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setSelectedProjectId(null)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                selectedProjectId === null
                  ? "bg-accent-soft text-accent"
                  : "text-muted-strong hover:bg-surface-hover"
              }`}
            >
              All projects
            </button>
            {projects.map((project) => (
              <button
                key={project._id}
                onClick={() => setSelectedProjectId(project._id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  selectedProjectId === project._id
                    ? "bg-accent-soft text-accent"
                    : "text-muted-strong hover:bg-surface-hover"
                }`}
              >
                <ProjectIcon name={project.name} color={project.color} size="xs" />
                {project.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            onClick={() => setPeopleOpen(true)}
            title="People"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground sm:px-2.5 sm:text-[13px]"
          >
            <Users size={14} />
            <span className="hidden lg:inline">People</span>
          </button>
          <button
            onClick={() => setProjectsOpen(true)}
            title="Projects"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground sm:px-2.5 sm:text-[13px]"
          >
            <FolderKanban size={14} />
            <span className="hidden lg:inline">Projects</span>
          </button>
          <Button variant="primary" size="sm" onClick={() => openNewTask()}>
            <Plus size={14} />
            <span>Task</span>
          </Button>
        </div>
      </div>

      <main className="flex flex-1 flex-col pt-1 md:min-h-0 md:pt-4">
        {tasks === undefined ? (
          <div className="flex flex-1 items-center justify-center text-[13px] text-muted">
            Loading…
          </div>
        ) : (
          <>
            {/* Desktop: full kanban board with drag and drop */}
            <div className="hidden min-h-0 flex-1 flex-col md:flex">
              <Board
                space="coding"
                tasks={filteredTasks}
                onTaskClick={openTask}
                onAddTask={openNewTask}
              />
            </div>

            {/* Mobile: filterable list without drag-and-drop conflicts */}
            <div className="flex flex-1 flex-col md:hidden">
              <MobileTaskList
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
        space="coding"
      />
      <ProjectsModal open={projectsOpen} onClose={() => setProjectsOpen(false)} />
      <PeopleModal open={peopleOpen} onClose={() => setPeopleOpen(false)} />
    </div>
  );
}
