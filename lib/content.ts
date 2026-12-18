import type { Id } from "@/convex/_generated/dataModel";

/** Project / channel filter shared by the References and To-do tabs of the Content space. */
export type ContentFilter = {
  /** `null` = everything, `"unsorted"` = items without a project. */
  projectId: Id<"projects"> | "unsorted" | null;
  /** Only meaningful together with a real `projectId`. */
  channelId: Id<"channels"> | null;
};

export const EMPTY_FILTER: ContentFilter = { projectId: null, channelId: null };

export function matchesFilter(
  item: { projectId?: Id<"projects">; channelId?: Id<"channels"> },
  filter: ContentFilter,
): boolean {
  if (filter.projectId === null) return true;
  if (filter.projectId === "unsorted") return !item.projectId;
  if (item.projectId !== filter.projectId) return false;
  if (filter.channelId !== null && item.channelId !== filter.channelId) return false;
  return true;
}

/**
 * Drops a project / channel from the filter once it no longer exists (deleted elsewhere), so
 * the filter bar and the views never disagree. `projects` undefined = still loading: keep as is.
 */
export function normalizeFilter(
  filter: ContentFilter,
  projects: { _id: Id<"projects">; channels: { _id: Id<"channels"> }[] }[] | undefined,
): ContentFilter {
  if (projects === undefined || filter.projectId === null) return filter;
  if (filter.projectId === "unsorted") {
    return filter.channelId === null ? filter : { projectId: "unsorted", channelId: null };
  }
  const project = projects.find((p) => p._id === filter.projectId);
  if (!project) return EMPTY_FILTER;
  if (filter.channelId !== null && !project.channels.some((c) => c._id === filter.channelId)) {
    return { projectId: project._id, channelId: null };
  }
  return filter;
}
