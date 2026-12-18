"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ContentFilter, normalizeFilter } from "@/lib/content";
import { CampaignDot, ProjectGlyph } from "./CampaignPicker";

const chip = (active: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
    active ? "bg-accent-soft text-accent" : "text-muted-strong hover:bg-surface-hover"
  }`;

const FADE = 28; // px

/**
 * "All · campaigns… · Unsorted", then — with a campaign selected — a divider and
 * "All projects · projects…". One horizontally scrolling row (no scrollbar) that takes the
 * remaining width; edges fade when there is more to scroll.
 */
export function CampaignFilterBar({
  value,
  onChange,
}: {
  value: ContentFilter;
  onChange: (f: ContentFilter) => void;
}) {
  const campaigns = useQuery(api.campaigns.list);
  const list = campaigns ?? [];
  const { campaignId, projectId } = normalizeFilter(value, campaigns);
  const selected =
    campaignId && campaignId !== "unsorted"
      ? (list.find((c) => c._id === campaignId) ?? null)
      : null;
  const showProjects = selected !== null && selected.projects.length > 0;

  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  // Track whether content is hidden past either edge (on scroll and on any size change).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => {
      const left = el.scrollLeft > 1;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, []);

  // Keep the selected chip (deepest selection) in view when the selection changes.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      const active = el.querySelectorAll<HTMLElement>('[data-active="true"]');
      const target = active[active.length - 1];
      if (!target) return;
      const box = el.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      if (rect.left < box.left + FADE) {
        el.scrollBy({ left: rect.left - box.left - FADE, behavior: "smooth" });
      } else if (rect.right > box.right - FADE) {
        el.scrollBy({ left: rect.right - box.right + FADE, behavior: "smooth" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [campaignId, projectId, showProjects]);

  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? `transparent, #000 ${FADE}px` : "#000"}, ${
          edges.right ? `#000 calc(100% - ${FADE}px), transparent` : "#000"
        })`
      : undefined;

  return (
    <div
      ref={scrollRef}
      style={{ maskImage: mask, WebkitMaskImage: mask }}
      className="min-w-0 flex-1 overflow-x-auto no-scrollbar py-0.5"
    >
      <div className="flex w-max items-center gap-1.5">
        <button
          type="button"
          data-active={campaignId === null}
          onClick={() => onChange({ campaignId: null, projectId: null })}
          className={chip(campaignId === null)}
        >
          All
        </button>
        {list.map((c) => (
          <button
            key={c._id}
            type="button"
            data-active={campaignId === c._id}
            onClick={() => onChange({ campaignId: c._id, projectId: null })}
            className={chip(campaignId === c._id)}
          >
            <CampaignDot color={c.color} />
            {c.name}
          </button>
        ))}
        <button
          type="button"
          data-active={campaignId === "unsorted"}
          onClick={() => onChange({ campaignId: "unsorted", projectId: null })}
          className={chip(campaignId === "unsorted")}
        >
          Unsorted
        </button>

        {showProjects && (
          <>
            <div aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border sm:mx-1.5" />
            <button
              type="button"
              data-active={projectId === null}
              onClick={() => onChange({ campaignId: selected._id, projectId: null })}
              className={`${chip(projectId === null)} animate-fade-up`}
            >
              All projects
            </button>
            {selected.projects.map((p) => (
              <button
                key={p._id}
                type="button"
                data-active={projectId === p._id}
                onClick={() => onChange({ campaignId: selected._id, projectId: p._id })}
                className={`${chip(projectId === p._id)} animate-fade-up`}
              >
                <ProjectGlyph name={p.name} size={13} />
                {p.name}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
