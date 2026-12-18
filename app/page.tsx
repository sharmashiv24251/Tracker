"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Status } from "@/lib/status";
import { Header } from "@/components/Header";
import { Board } from "@/components/Board";
import { MobileTaskList } from "@/components/MobileTaskList";
import { TaskModal } from "@/components/TaskModal";
import { ProjectsModal } from "@/components/ProjectsModal";
import { PeopleModal } from "@/components/PeopleModal";
import { useFolder } from "@/components/FolderSwitcher";
import { ContentComingSoon } from "@/components/ContentComingSoon";
import { Portal } from "@/components/Portal";

export default function Home() {
  const [folder, setFolder] = useFolder();
  const tasks = useQuery(api.tasks.list);

  const [selectedProjectId, setSelectedProjectId] = useState<Id<"projects"> | null>(null);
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
    setActiveTaskId(null);
    setDefaultStatus(status);
    setTaskModalOpen(true);
  };

  const openTask = (id: Id<"tasks">) => {
    setActiveTaskId(id);
    setTaskModalOpen(true);
  };

  const goToPortal = () => {
    setTaskModalOpen(false);
    setProjectsOpen(false);
    setPeopleOpen(false);
    setFolder(null);
  };

  // Every fresh load starts at the welcome portal until a folder is picked.
  if (folder === null) return <Portal onSelect={setFolder} />;

  return (
    // On desktop the app is locked to the viewport so the board fills the space under the
    // header and each column scrolls on its own; mobile keeps normal page scrolling.
    <div className="flex min-h-screen flex-1 flex-col md:h-dvh md:min-h-0 md:flex-none md:overflow-hidden">
      <Header
        folder={folder}
        onFolderChange={setFolder}
        onHome={goToPortal}
        selectedProjectId={selectedProjectId}
        onSelectProject={setSelectedProjectId}
        selectedAssigneeId={selectedAssigneeId}
        onSelectAssignee={setSelectedAssigneeId}
        onNewTask={() => openNewTask()}
        onOpenProjects={() => setProjectsOpen(true)}
        onOpenPeople={() => setPeopleOpen(true)}
      />

      <main className="flex flex-1 flex-col pt-3 md:min-h-0 md:pt-5">
        {folder === "content" ? (
          <ContentComingSoon />
        ) : tasks === undefined ? (
          <div className="flex flex-1 items-center justify-center text-[13px] text-muted">
            Loading…
          </div>
        ) : (
          <>
            {/* Desktop View: Full Kanban Board with Drag and Drop */}
            <div className="hidden md:flex min-h-0 flex-1 flex-col">
              <Board tasks={filteredTasks} onTaskClick={openTask} onAddTask={openNewTask} />
            </div>

            {/* Mobile View: Clean filterable list without drag-and-drop conflicts */}
            <div className="flex md:hidden flex-1 flex-col">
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
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        taskId={activeTaskId}
        defaultStatus={defaultStatus}
      />
      <ProjectsModal open={projectsOpen} onClose={() => setProjectsOpen(false)} />
      <PeopleModal open={peopleOpen} onClose={() => setPeopleOpen(false)} />
    </div>
  );
}
