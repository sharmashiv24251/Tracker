"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { Bookmark, ChefHat, ListTodo, Megaphone } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { ContentFilter, EMPTY_FILTER, normalizeFilter } from "@/lib/content";
import { ContentTab, useNav } from "@/lib/nav";
import { CampaignFilterBar } from "./campaigns/CampaignFilterBar";
import { CampaignsModal } from "./campaigns/CampaignsModal";
import { ReferencesView } from "./references/ReferencesView";
import { ContentTodoView } from "./todo/ContentTodoView";
import { RecipesView } from "./recipes/RecipesView";

const TABS: { id: ContentTab; label: string; Icon: typeof Bookmark }[] = [
  { id: "references", label: "References", Icon: Bookmark },
  { id: "todo", label: "To-do", Icon: ListTodo },
  { id: "recipes", label: "Recipes", Icon: ChefHat },
];

/**
 * Content planner: References | To-do (sharing one campaign / project filter) | Recipes (how
 * the good stuff was made; not filed under campaigns, so the filter hides there).
 */
export function ContentSpace() {
  const { contentTab, go } = useNav();
  const campaigns = useQuery(api.campaigns.list);
  const [rawFilter, setFilter] = useState<ContentFilter>(EMPTY_FILTER);
  const [campaignsOpen, setCampaignsOpen] = useState(false);

  // Campaigns / projects deleted elsewhere fall back gracefully instead of filtering to nothing.
  const filter = normalizeFilter(rawFilter, campaigns);
  const filtered = contentTab !== "recipes";

  const campaignsButton = (className: string) => (
    <button
      type="button"
      onClick={() => setCampaignsOpen(true)}
      title="Manage campaigns"
      className={`items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground sm:px-2.5 sm:text-[13px] ${className}`}
    >
      <Megaphone size={14} />
      <span>Campaigns</span>
    </button>
  );

  return (
    <div className="flex flex-1 flex-col md:min-h-0">
      <div className="flex shrink-0 flex-col gap-2.5 px-4 pt-3 sm:px-6 md:flex-row md:items-center md:gap-3 md:pt-4">
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Content view"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
          >
            {TABS.map(({ id, label, Icon }) => {
              const active = contentTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => go({ contentTab: id })}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-[color,background-color,transform] duration-150 active:scale-[0.96] ${
                    active
                      ? "bg-accent-soft text-accent"
                      : "text-muted-strong hover:bg-surface-hover hover:text-foreground"
                  }`}
                >
                  <Icon size={14} />
                  {label}
                </button>
              );
            })}
          </div>
          {filtered && campaignsButton("inline-flex shrink-0 md:hidden")}
        </div>

        {filtered && (
          <>
            <div className="hidden h-5 w-px shrink-0 bg-border md:block" />

            <CampaignFilterBar value={filter} onChange={setFilter} />

            {campaignsButton("hidden shrink-0 md:inline-flex")}
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-3 md:min-h-0 md:pt-4">
        {contentTab === "references" && <ReferencesView filter={filter} />}
        {contentTab === "todo" && <ContentTodoView filter={filter} />}
        {contentTab === "recipes" && <RecipesView />}
      </div>

      <CampaignsModal open={campaignsOpen} onClose={() => setCampaignsOpen(false)} />
    </div>
  );
}
