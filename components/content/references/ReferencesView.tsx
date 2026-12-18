"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { Bookmark, ImagePlus, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/Button";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { ContentFilter, matchesFilter } from "@/lib/content";
import { useNav } from "@/lib/nav";
import { looksLikeUrl } from "@/lib/links";
import { ReferenceCard } from "./ReferenceCard";
import { Placement, ReferenceComposer, filesFrom, urlFrom } from "./ReferenceComposer";
import { ReferenceDetail } from "./ReferenceDetail";
import { ReferenceItem } from "./shared";
import { useNow } from "./time";

// ---------------------------------------------------------------- masonry columns

const GRID_GAP = 12;

/**
 * Narrowest a column may get: cards shrink as the library grows (≤ 4 → roomy, 5–12 → medium,
 * more → dense) so many references stay scannable.
 */
function minColumnWidth(count: number): number {
  if (count <= 4) return 300;
  if (count <= 12) return 250;
  return 210;
}

/** How many masonry columns fit the grid's width for this many references. */
function columnsFor(width: number, count: number): number {
  if (width <= 0) return 1;
  let n = Math.max(1, Math.floor((width + GRID_GAP) / (minColumnWidth(count) + GRID_GAP)));
  // Phones (≥ 360px wide) show two columns once there are a few items.
  if (count >= 3 && width >= 320) n = Math.max(n, 2);
  return n;
}

/** Tracks an element's content width. */
function useWidth<T extends HTMLElement>(): [(el: T | null) => void, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((el: T | null) => {
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth((prev) => (Math.abs(prev - w) < 1 ? prev : w));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

// ---------------------------------------------------------------- helpers

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

/** Some other overlay (task modal, campaigns modal, lightbox, a dropdown) is in front. */
function otherLayerOpen(): boolean {
  return (
    document.querySelector(".animate-overlay-in") !== null ||
    document.querySelector(".card-shadow-lg.fixed") !== null
  );
}

function hasDragPayload(types: readonly string[]): boolean {
  return types.includes("Files") || types.includes("text/uri-list");
}

type ComposerState = { key: number; url?: string; files?: File[] };

// ---------------------------------------------------------------- view

/** The reference repository: masonry grid of saved links / images / videos + composer + detail. */
export function ReferencesView({ filter }: { filter: ContentFilter }) {
  const references = useQuery(api.references.list);
  const campaigns = useQuery(api.campaigns.list);
  const { referenceId, go } = useNav();
  const now = useNow();
  const [gridRef, gridWidth] = useWidth<HTMLDivElement>();

  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const keyRef = useRef(0);

  const items = useMemo(
    () => (references ?? []).filter((r) => matchesFilter(r, filter)),
    [references, filter],
  );

  const columns = columnsFor(gridWidth, items.length);
  const dense = items.length > 12;

  // Round-robin into columns so the newest items form the top row (left → right) and an
  // added item never reshuffles the whole grid the way CSS `columns` would.
  const columnItems = useMemo(() => {
    const cols: ReferenceItem[][] = Array.from({ length: columns }, () => []);
    items.forEach((item, i) => cols[i % columns].push(item));
    return cols;
  }, [items, columns]);

  const defaultPlacement: Placement = useMemo(() => {
    if (filter.campaignId === null || filter.campaignId === "unsorted") {
      return { campaignId: null, projectId: null };
    }
    return { campaignId: filter.campaignId, projectId: filter.projectId };
  }, [filter]);

  const filterLabel = useMemo(() => {
    if (filter.campaignId === null) return null;
    if (filter.campaignId === "unsorted") return "Unsorted";
    const c = campaigns?.find((x) => x._id === filter.campaignId);
    if (!c) return null;
    const p = filter.projectId ? c.projects.find((x) => x._id === filter.projectId) : null;
    return p ? `${c.name} › ${p.name}` : c.name;
  }, [filter, campaigns]);

  const openComposer = useCallback((init: { url?: string; files?: File[] } = {}) => {
    keyRef.current += 1;
    setComposer({ key: keyRef.current, ...init });
  }, []);

  const openDetail = useCallback((item: ReferenceItem) => go({ referenceId: item._id }), [go]);
  const closeDetail = useCallback(() => go({ referenceId: null }), [go]);

  const composerOpen = composer !== null;
  const detailOpen = referenceId !== null;
  const blocked = composerOpen || detailOpen;

  // Paste anywhere in the view (outside text fields) → composer, prefilled.
  useEffect(() => {
    if (blocked) return;
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      if (otherLayerOpen()) return;
      const files = filesFrom(e.clipboardData);
      if (files.length > 0) {
        e.preventDefault();
        openComposer({ files });
        return;
      }
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (looksLikeUrl(text)) {
        e.preventDefault();
        openComposer({ url: text.trim() });
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [blocked, openComposer]);

  // Drag & drop of files or links over the view. Events from the composer / detail (portals)
  // also bubble here through the React tree; those layers handle drops themselves.
  const onDragEnter = (e: React.DragEvent) => {
    if (blocked || !hasDragPayload(e.dataTransfer.types)) return;
    e.preventDefault();
    dragDepth.current += 1;
    if (!dragging) setDragging(true);
  };
  const onDragOver = (e: React.DragEvent) => {
    if (blocked || !hasDragPayload(e.dataTransfer.types)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = () => {
    if (blocked) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };
  const onDrop = (e: React.DragEvent) => {
    dragDepth.current = 0;
    setDragging(false);
    if (blocked) return;
    const files = filesFrom(e.dataTransfer);
    if (files.length > 0) {
      e.preventDefault();
      openComposer({ files });
      return;
    }
    const url = urlFrom(e.dataTransfer);
    if (url) {
      e.preventDefault();
      openComposer({ url });
    }
  };

  const loading = references === undefined;
  const count = items.length;

  return (
    <div
      className="relative flex flex-1 flex-col md:min-h-0"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="flex flex-1 flex-col px-4 pb-8 sm:px-6 md:min-h-0 md:overflow-y-auto">
        {/* Header row */}
        <div className="flex items-center gap-3 pb-3">
          <div className="min-w-0 flex-1 text-[13px] text-muted">
            {loading ? (
              <span className="inline-block h-3.5 w-24 animate-pulse rounded bg-surface-hover align-middle" />
            ) : (
              <span>
                <span className="font-mono font-medium tabular-nums text-foreground">{count}</span>{" "}
                {count === 1 ? "reference" : "references"}
                <span className="hidden lg:inline">
                  {" "}
                  · paste a link or drop a file anywhere
                </span>
              </span>
            )}
          </div>
          <Button variant="primary" size="sm" onClick={() => openComposer()} className="shrink-0">
            <Plus size={14} />
            Add reference
          </Button>
        </div>

        <div ref={gridRef} className="flex flex-1 flex-col">
          {loading ? (
            <SkeletonGrid columns={columnsFor(gridWidth, 4)} />
          ) : count === 0 ? (
            <EmptyState
              label={filterLabel}
              hasAny={(references ?? []).length > 0}
              onAdd={() => openComposer()}
            />
          ) : (
            <div className="flex items-start" style={{ gap: GRID_GAP }}>
              {columnItems.map((col, ci) => (
                <div key={ci} className="flex min-w-0 flex-1 flex-col" style={{ gap: GRID_GAP }}>
                  {col.map((item) => (
                    <ReferenceCard
                      key={item._id}
                      item={item}
                      now={now}
                      onOpen={openDetail}
                      dense={dense}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {dragging && (
        <div className="animate-overlay-in pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent/70 bg-accent-soft/70 backdrop-blur-[2px] sm:inset-3">
          <div className="flex flex-col items-center gap-2 text-center">
            <ImagePlus size={28} className="text-accent" />
            <div className="font-heading text-[16px] font-bold text-foreground">Drop it here</div>
            <div className="text-[12px] text-muted-strong">Images, videos, files or links</div>
          </div>
        </div>
      )}

      {composer && (
        <ReferenceComposer
          key={composer.key}
          initialUrl={composer.url}
          initialFiles={composer.files}
          defaultPlacement={defaultPlacement}
          onClose={() => setComposer(null)}
        />
      )}

      {referenceId && (
        <ReferenceDetail
          key={referenceId}
          id={referenceId}
          fallback={references?.find((r) => r._id === referenceId)}
          onClose={closeDetail}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------- states

function SkeletonGrid({ columns }: { columns: number }) {
  const heights = [220, 150, 260, 180, 200, 240, 170, 210];
  return (
    <div className="flex items-start gap-3" aria-busy="true" aria-label="Loading references">
      {Array.from({ length: columns }, (_, ci) => (
        <div key={ci} className="flex min-w-0 flex-1 flex-col gap-3">
          {[0, 1].map((ri) => (
            <div
              key={ri}
              className="overflow-hidden rounded-xl border border-border bg-surface"
              style={{ opacity: 1 - ri * 0.35 }}
            >
              <div
                className="animate-pulse bg-surface-hover"
                style={{ height: heights[(ci * 2 + ri) % heights.length] }}
              />
              <div className="space-y-2 p-3">
                <div className="h-3 w-3/4 animate-pulse rounded bg-surface-hover" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-surface-hover" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function EmptyState({
  label,
  hasAny,
  onAdd,
}: {
  label: string | null;
  hasAny: boolean;
  onAdd: () => void;
}) {
  const heading = label
    ? `Nothing saved for ${label} yet`
    : hasAny
      ? "Nothing here yet"
      : "No references yet";
  return (
    <div className="flex flex-1 items-start justify-center pt-2 md:items-center md:pt-0">
      <button
        type="button"
        onClick={onAdd}
        className="group flex w-full max-w-xl flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-border-strong px-6 py-12 text-center transition-colors hover:border-accent/50 hover:bg-surface/60 sm:py-16"
      >
        <div className="flex items-center -space-x-2">
          {(["youtube", "instagram", "x", "reddit", "linkedin"] as const).map((p, i) => (
            <span
              key={p}
              className="flex size-9 items-center justify-center rounded-full border border-border bg-surface shadow-sm transition-transform duration-200 group-hover:-translate-y-0.5"
              style={{ transitionDelay: `${i * 30}ms` }}
            >
              <PlatformIcon platform={p} size={16} />
            </span>
          ))}
        </div>
        <div className="space-y-1.5">
          <div className="font-heading text-[18px] font-bold text-foreground [font-stretch:105%]">{heading}</div>
          <p className="mx-auto max-w-sm text-[13px] leading-relaxed text-muted">
            Paste a link anywhere on this page, or drop images, videos and files here. The good
            posts, reels and threads you keep meaning to come back to.
          </p>
        </div>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-medium text-accent-foreground shadow-sm shadow-accent/20 transition-colors group-hover:bg-accent-hover">
          <Bookmark size={14} />
          Add reference
        </span>
      </button>
    </div>
  );
}
