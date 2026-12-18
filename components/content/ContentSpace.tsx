"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { Bookmark, ChefHat, ListTodo, Radio } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { ContentFilter, normalizeFilter } from "@/lib/content";
import { ContentTab, useNav } from "@/lib/nav";
import { ProjectFilterBar } from "./projects/ProjectFilterBar";
import { ChannelsModal } from "./projects/ChannelsModal";
import { ReferencesView } from "./references/ReferencesView";
import { ContentTodoView } from "./todo/ContentTodoView";
import { RecipesView } from "./recipes/RecipesView";

const TABS: { id: ContentTab; label: string; Icon: typeof Bookmark }[] = [
  { id: "references", label: "References", Icon: Bookmark },
  { id: "todo", label: "To-do", Icon: ListTodo },
  { id: "recipes", label: "Recipes", Icon: ChefHat },
];

/**
 * Content planner: References | To-do (sharing one project / channel filter) | Recipes (how
 * the good stuff was made; not filed under projects, so the filter hides there).
 */
export function ContentSpace() {
  const { contentTab, contentFilter: rawFilter, go } = useNav();
  const projects = useQuery(api.projects.listWithChannels);
  const setFilter = (f: ContentFilter) => go({ contentFilter: f });
  const [channelsOpen, setChannelsOpen] = useState(false);

  // Projects / channels deleted elsewhere fall back gracefully instead of filtering to nothing.
  const filter = normalizeFilter(rawFilter, projects);
  const filtered = contentTab !== "recipes";

  const channelsButton = (className: string) => (
    <button
      type="button"
      onClick={() => setChannelsOpen(true)}
      title="Projects & channels"
      className={`items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground sm:px-2.5 sm:text-[13px] ${className}`}
    >
      <Radio size={14} />
      <span>Channels</span>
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
          {filtered && channelsButton("inline-flex shrink-0 md:hidden")}
        </div>

        {filtered && (
          <>
            <div className="hidden h-5 w-px shrink-0 bg-border md:block" />

            <ProjectFilterBar value={filter} onChange={setFilter} />

            {channelsButton("hidden shrink-0 md:inline-flex")}
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-3 md:min-h-0 md:pt-4">
        {contentTab === "references" && <ReferencesView filter={filter} />}
        {contentTab === "todo" && <ContentTodoView filter={filter} />}
        {contentTab === "recipes" && <RecipesView />}
      </div>

      <ChannelsModal open={channelsOpen} onClose={() => setChannelsOpen(false)} />
    </div>
  );
}
