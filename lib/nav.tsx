"use client";

import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { Id } from "@/convex/_generated/dataModel";
import { ContentFilter, EMPTY_FILTER } from "@/lib/content";

/**
 * In-memory navigation for the single-page app. Not persisted: a fresh load always lands on
 * the welcome portal (`space: null`).
 */

export type Space = "projects" | "coding" | "content" | "whiteboard" | "drive";
export type ContentTab = "references" | "todo" | "recipes";

type NavState = {
  space: Space | null;
  contentTab: ContentTab;
  referenceId: Id<"references"> | null;
  taskId: Id<"tasks"> | null;
  /** Open Drive folder (null = Drive root). Kept when switching spaces. */
  driveFolderId: Id<"driveFolders"> | null;
  /** Open project page (null = the first one). Kept when switching spaces. */
  projectPageId: Id<"projects"> | null;
  /** Software board's project filter (null = all). Kept when switching spaces. */
  softwareProjectId: Id<"projects"> | null;
  /** Content's project / channel filter (References and To-do). Kept when switching spaces. */
  contentFilter: ContentFilter;
};

export type NavTarget = Partial<NavState>;

type NavValue = NavState & { go: (to: NavTarget) => void };

const INITIAL: NavState = {
  space: null,
  contentTab: "references",
  referenceId: null,
  taskId: null,
  driveFolderId: null,
  projectPageId: null,
  softwareProjectId: null,
  contentFilter: EMPTY_FILTER,
};

const NavContext = createContext<NavValue | null>(null);

export function NavProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<NavState>(INITIAL);

  // Merges `to` into the current state. Switching space clears the open reference / task
  // unless they are passed in the same call (e.g. a notification jumping to a task).
  const go = useCallback((to: NavTarget) => {
    setState((prev) => {
      const next: NavState = { ...prev };
      if (to.space !== undefined) next.space = to.space;
      if (to.contentTab !== undefined) next.contentTab = to.contentTab;
      if (to.referenceId !== undefined) next.referenceId = to.referenceId;
      if (to.taskId !== undefined) next.taskId = to.taskId;
      if (to.driveFolderId !== undefined) next.driveFolderId = to.driveFolderId;
      if (to.projectPageId !== undefined) next.projectPageId = to.projectPageId;
      if (to.softwareProjectId !== undefined) next.softwareProjectId = to.softwareProjectId;
      if (to.contentFilter !== undefined) next.contentFilter = to.contentFilter;
      // Switching space or content tab clears the open reference / task unless passed in the
      // same call, so a stale one doesn't pop open again when the user comes back.
      if (
        (to.space !== undefined && to.space !== prev.space) ||
        (to.contentTab !== undefined && to.contentTab !== prev.contentTab)
      ) {
        if (to.referenceId === undefined) next.referenceId = null;
        if (to.taskId === undefined) next.taskId = null;
      }
      return next;
    });
  }, []);

  const value = useMemo<NavValue>(() => ({ ...state, go }), [state, go]);

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export function useNav(): NavValue {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error("useNav must be used inside <NavProvider>");
  return ctx;
}
