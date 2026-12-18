"use client";

import { useQuery } from "convex/react";
import { ChevronDown, Hash, Inbox } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { Dropdown } from "@/components/ui/Dropdown";
import { PlatformIcon, platformFromName } from "@/components/ui/PlatformIcon";

// --- small shared bits -------------------------------------------------------

/** The project's colour dot. */
export function ProjectDot({ color, className = "" }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2 shrink-0 rounded-full ${className}`}
      style={{ background: color }}
    />
  );
}

/** Platform glyph for a channel ("LinkedIn content" → LinkedIn), else a quiet hash. */
export function ChannelGlyph({
  name,
  size = 13,
  colored = true,
}: {
  name: string;
  size?: number;
  colored?: boolean;
}) {
  const platform = platformFromName(name);
  if (platform) return <PlatformIcon platform={platform} size={size} colored={colored} />;
  return <Hash size={size} className="shrink-0 text-muted" aria-hidden />;
}

// --- ProjectLabel -----------------------------------------------------------

const LABEL_SIZES = {
  xs: { box: "h-5 gap-1 px-1.5 text-[11px]", glyph: 11 },
  sm: { box: "h-6 gap-1.5 px-2 text-[12px]", glyph: 12 },
};

/** Compact chip for cards: "● No Stress Agents › [in] LinkedIn content", or "Unsorted". */
export function ProjectLabel({
  project,
  channel,
  size = "xs",
}: {
  project: Doc<"projects"> | null;
  channel: Doc<"channels"> | null;
  size?: "xs" | "sm";
}) {
  const s = LABEL_SIZES[size];
  if (!project) {
    return (
      <span
        className={`inline-flex max-w-full shrink-0 items-center rounded-md bg-surface-hover font-medium text-muted ${s.box}`}
      >
        <Inbox size={s.glyph} className="shrink-0" aria-hidden />
        Unsorted
      </span>
    );
  }
  return (
    <span
      title={channel ? `${project.name} › ${channel.name}` : project.name}
      className={`inline-flex min-w-0 max-w-full items-center rounded-md bg-surface-hover font-medium text-muted-strong ${s.box}`}
    >
      <ProjectDot color={project.color} />
      <span className="min-w-0 truncate">{project.name}</span>
      {channel && (
        <>
          <span className="shrink-0 text-muted">›</span>
          <ChannelGlyph name={channel.name} size={s.glyph} />
          <span className="min-w-0 truncate">{channel.name}</span>
        </>
      )}
    </span>
  );
}

// --- PlacementPicker -----------------------------------------------------------

export type Placement = { projectId: Id<"projects"> | null; channelId: Id<"channels"> | null };

const UNSORTED = "unsorted";

function encode(v: Placement): string {
  if (!v.projectId) return UNSORTED;
  if (v.channelId) return `c:${v.projectId}:${v.channelId}`;
  return `p:${v.projectId}`;
}

function decode(value: string): Placement {
  if (value.startsWith("c:")) {
    const [, projectId, channelId] = value.split(":");
    return { projectId: projectId as Id<"projects">, channelId: channelId as Id<"channels"> };
  }
  if (value.startsWith("p:")) {
    return { projectId: value.slice(2) as Id<"projects">, channelId: null };
  }
  return { projectId: null, channelId: null };
}

/** One dropdown to file something under Unsorted / a project / a project › channel. */
export function PlacementPicker({
  projectId,
  channelId,
  onChange,
}: {
  projectId: Id<"projects"> | null;
  channelId: Id<"channels"> | null;
  onChange: (v: Placement) => void;
}) {
  const projects = useQuery(api.projects.listWithChannels) ?? [];

  const project = projectId ? (projects.find((p) => p._id === projectId) ?? null) : null;
  const channel =
    project && channelId ? (project.channels.find((c) => c._id === channelId) ?? null) : null;

  const options = [
    { value: UNSORTED, label: "Unsorted" },
    ...projects.flatMap((p) => [
      { value: encode({ projectId: p._id, channelId: null }), label: p.name },
      ...p.channels.map((c) => ({
        value: encode({ projectId: p._id, channelId: c._id }),
        label: c.name,
      })),
    ]),
  ];

  const current = encode({ projectId: project?._id ?? null, channelId: channel?._id ?? null });

  return (
    <Dropdown
      value={current}
      onChange={(v) => onChange(decode(v))}
      options={options}
      renderTrigger={(_, open) => (
        <span
          className={`inline-flex max-w-[260px] items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-hover ${open ? "bg-surface-hover" : ""}`}
        >
          {project ? (
            <>
              <ProjectDot color={project.color} />
              <span className="min-w-0 truncate">{project.name}</span>
              {channel && (
                <>
                  <span className="shrink-0 text-muted">›</span>
                  <ChannelGlyph name={channel.name} size={12} />
                  <span className="min-w-0 truncate">{channel.name}</span>
                </>
              )}
            </>
          ) : (
            <>
              <Inbox size={12} className="shrink-0 text-muted" />
              <span className="text-muted-strong">Unsorted</span>
            </>
          )}
          <ChevronDown size={12} className="shrink-0 text-muted" />
        </span>
      )}
      renderOption={(opt, active) => {
        const v = decode(opt.value);
        const p = v.projectId ? projects.find((x) => x._id === v.projectId) : null;
        const weight = active ? "font-medium text-foreground" : "text-muted-strong";
        if (!p) {
          return (
            <span className={`inline-flex items-center gap-2 ${weight}`}>
              <Inbox size={13} className="shrink-0 text-muted" />
              Unsorted
            </span>
          );
        }
        if (v.channelId) {
          return (
            <span className={`inline-flex min-w-0 items-center gap-2 pl-4 ${weight}`}>
              <ChannelGlyph name={String(opt.label)} size={13} />
              <span className="truncate">{opt.label}</span>
            </span>
          );
        }
        return (
          <span className={`inline-flex min-w-0 items-center gap-2 ${weight}`}>
            <ProjectDot color={p.color} />
            <span className="truncate">{opt.label}</span>
          </span>
        );
      }}
    />
  );
}
