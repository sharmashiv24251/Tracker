import type { Id } from "@/convex/_generated/dataModel";

/** Campaign / project filter shared by the References and To-do tabs of the Content space. */
export type ContentFilter = {
  /** `null` = everything, `"unsorted"` = items without a campaign. */
  campaignId: Id<"campaigns"> | "unsorted" | null;
  /** Only meaningful together with a real `campaignId`. */
  projectId: Id<"campaignProjects"> | null;
};

export const EMPTY_FILTER: ContentFilter = { campaignId: null, projectId: null };

export function matchesFilter(
  item: { campaignId?: Id<"campaigns">; campaignProjectId?: Id<"campaignProjects"> },
  filter: ContentFilter,
): boolean {
  if (filter.campaignId === null) return true;
  if (filter.campaignId === "unsorted") return !item.campaignId;
  if (item.campaignId !== filter.campaignId) return false;
  if (filter.projectId !== null && item.campaignProjectId !== filter.projectId) return false;
  return true;
}

/**
 * Drops a campaign / project from the filter once it no longer exists (deleted elsewhere), so
 * the filter bar and the views never disagree. `campaigns` undefined = still loading: keep as is.
 */
export function normalizeFilter(
  filter: ContentFilter,
  campaigns:
    | { _id: Id<"campaigns">; projects: { _id: Id<"campaignProjects"> }[] }[]
    | undefined,
): ContentFilter {
  if (campaigns === undefined || filter.campaignId === null) return filter;
  if (filter.campaignId === "unsorted") {
    return filter.projectId === null ? filter : { campaignId: "unsorted", projectId: null };
  }
  const campaign = campaigns.find((c) => c._id === filter.campaignId);
  if (!campaign) return EMPTY_FILTER;
  if (filter.projectId !== null && !campaign.projects.some((p) => p._id === filter.projectId)) {
    return { campaignId: campaign._id, projectId: null };
  }
  return filter;
}
