"use client";

import { useQuery } from "convex/react";
import { ChevronDown, Hash, Inbox } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { Dropdown } from "@/components/ui/Dropdown";
import { PlatformIcon, platformFromName } from "@/components/ui/PlatformIcon";

// --- small shared bits -------------------------------------------------------

/** The campaign's colour dot. */
export function CampaignDot({ color, className = "" }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block size-2 shrink-0 rounded-full ${className}`}
      style={{ background: color }}
    />
  );
}

/** Platform glyph for a campaign project ("LinkedIn content" → LinkedIn), else a quiet hash. */
export function ProjectGlyph({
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

// --- CampaignLabel -----------------------------------------------------------

const LABEL_SIZES = {
  xs: { box: "h-5 gap-1 px-1.5 text-[11px]", glyph: 11 },
  sm: { box: "h-6 gap-1.5 px-2 text-[12px]", glyph: 12 },
};

/** Compact chip for cards: "● No Stress Agents › [in] LinkedIn content", or "Unsorted". */
export function CampaignLabel({
  campaign,
  project,
  size = "xs",
}: {
  campaign: Doc<"campaigns"> | null;
  project: Doc<"campaignProjects"> | null;
  size?: "xs" | "sm";
}) {
  const s = LABEL_SIZES[size];
  if (!campaign) {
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
      title={project ? `${campaign.name} › ${project.name}` : campaign.name}
      className={`inline-flex min-w-0 max-w-full items-center rounded-md bg-surface-hover font-medium text-muted-strong ${s.box}`}
    >
      <CampaignDot color={campaign.color} />
      <span className="min-w-0 truncate">{campaign.name}</span>
      {project && (
        <>
          <span className="shrink-0 text-muted">›</span>
          <ProjectGlyph name={project.name} size={s.glyph} />
          <span className="min-w-0 truncate">{project.name}</span>
        </>
      )}
    </span>
  );
}

// --- CampaignPicker ----------------------------------------------------------

type PickerValue = { campaignId: Id<"campaigns"> | null; projectId: Id<"campaignProjects"> | null };

const UNSORTED = "unsorted";

function encode(v: PickerValue): string {
  if (!v.campaignId) return UNSORTED;
  if (v.projectId) return `p:${v.campaignId}:${v.projectId}`;
  return `c:${v.campaignId}`;
}

function decode(value: string): PickerValue {
  if (value.startsWith("p:")) {
    const [, campaignId, projectId] = value.split(":");
    return {
      campaignId: campaignId as Id<"campaigns">,
      projectId: projectId as Id<"campaignProjects">,
    };
  }
  if (value.startsWith("c:")) {
    return { campaignId: value.slice(2) as Id<"campaigns">, projectId: null };
  }
  return { campaignId: null, projectId: null };
}

/** One dropdown to file something under Unsorted / a campaign / a campaign › project. */
export function CampaignPicker({
  campaignId,
  projectId,
  onChange,
}: {
  campaignId: Id<"campaigns"> | null;
  projectId: Id<"campaignProjects"> | null;
  onChange: (v: PickerValue) => void;
}) {
  const campaigns = useQuery(api.campaigns.list) ?? [];

  const campaign = campaignId ? (campaigns.find((c) => c._id === campaignId) ?? null) : null;
  const project =
    campaign && projectId ? (campaign.projects.find((p) => p._id === projectId) ?? null) : null;

  const options = [
    { value: UNSORTED, label: "Unsorted" },
    ...campaigns.flatMap((c) => [
      { value: encode({ campaignId: c._id, projectId: null }), label: c.name },
      ...c.projects.map((p) => ({
        value: encode({ campaignId: c._id, projectId: p._id }),
        label: p.name,
      })),
    ]),
  ];

  const current = encode({
    campaignId: campaign?._id ?? null,
    projectId: project?._id ?? null,
  });

  return (
    <Dropdown
      value={current}
      onChange={(v) => onChange(decode(v))}
      options={options}
      renderTrigger={(_, open) => (
        <span
          className={`inline-flex max-w-[260px] items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-[12px] font-medium text-foreground transition-colors hover:bg-surface-hover ${open ? "bg-surface-hover" : ""}`}
        >
          {campaign ? (
            <>
              <CampaignDot color={campaign.color} />
              <span className="min-w-0 truncate">{campaign.name}</span>
              {project && (
                <>
                  <span className="shrink-0 text-muted">›</span>
                  <ProjectGlyph name={project.name} size={12} />
                  <span className="min-w-0 truncate">{project.name}</span>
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
        const c = v.campaignId ? campaigns.find((x) => x._id === v.campaignId) : null;
        const weight = active ? "font-medium text-foreground" : "text-muted-strong";
        if (!c) {
          return (
            <span className={`inline-flex items-center gap-2 ${weight}`}>
              <Inbox size={13} className="shrink-0 text-muted" />
              Unsorted
            </span>
          );
        }
        if (v.projectId) {
          return (
            <span className={`inline-flex min-w-0 items-center gap-2 pl-4 ${weight}`}>
              <ProjectGlyph name={String(opt.label)} size={13} />
              <span className="truncate">{opt.label}</span>
            </span>
          );
        }
        return (
          <span className={`inline-flex min-w-0 items-center gap-2 ${weight}`}>
            <CampaignDot color={c.color} />
            <span className="truncate">{opt.label}</span>
          </span>
        );
      }}
    />
  );
}
