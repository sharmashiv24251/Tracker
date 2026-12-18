"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ContentFilter, normalizeFilter } from "@/lib/content";
import { ChannelGlyph, ProjectDot } from "./PlacementPicker";

const chip = (active: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
    active ? "bg-accent-soft text-accent" : "text-muted-strong hover:bg-surface-hover"
  }`;

const FADE = 28; // px

/**
 * "All · projects… · Unsorted", then — with a project selected — a divider and
 * "All channels · channels…". One horizontally scrolling row (no scrollbar) that takes the
 * remaining width; edges fade when there is more to scroll.
 */
export function ProjectFilterBar({
  value,
  onChange,
}: {
  value: ContentFilter;
  onChange: (f: ContentFilter) => void;
}) {
  const projects = useQuery(api.projects.listWithChannels);
  const list = projects ?? [];
  const { projectId, channelId } = normalizeFilter(value, projects);
  const selected =
    projectId && projectId !== "unsorted" ? (list.find((p) => p._id === projectId) ?? null) : null;
  const showChannels = selected !== null && selected.channels.length > 0;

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
  }, [projectId, channelId, showChannels]);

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
          data-active={projectId === null}
          onClick={() => onChange({ projectId: null, channelId: null })}
          className={chip(projectId === null)}
        >
          All
        </button>
        {list.map((p) => (
          <button
            key={p._id}
            type="button"
            data-active={projectId === p._id}
            onClick={() => onChange({ projectId: p._id, channelId: null })}
            className={chip(projectId === p._id)}
          >
            <ProjectDot color={p.color} />
            {p.name}
          </button>
        ))}
        <button
          type="button"
          data-active={projectId === "unsorted"}
          onClick={() => onChange({ projectId: "unsorted", channelId: null })}
          className={chip(projectId === "unsorted")}
        >
          Unsorted
        </button>

        {showChannels && (
          <>
            <div aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border sm:mx-1.5" />
            <button
              type="button"
              data-active={channelId === null}
              onClick={() => onChange({ projectId: selected._id, channelId: null })}
              className={`${chip(channelId === null)} animate-fade-up`}
            >
              All channels
            </button>
            {selected.channels.map((c) => (
              <button
                key={c._id}
                type="button"
                data-active={channelId === c._id}
                onClick={() => onChange({ projectId: selected._id, channelId: c._id })}
                className={`${chip(channelId === c._id)} animate-fade-up`}
              >
                <ChannelGlyph name={c.name} size={13} />
                {c.name}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
