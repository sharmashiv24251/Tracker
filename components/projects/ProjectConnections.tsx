"use client";

import { useQuery } from "convex/react";
import { ArrowRight, Bookmark, Code2, ListTodo } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useNav } from "@/lib/nav";
import { ChannelGlyph } from "@/components/content/projects/PlacementPicker";

/**
 * Everything filed under the project elsewhere in HQ: its software tasks, content to-dos,
 * references and channels, each a jump to that space already filtered to this project.
 */
export function ProjectConnections({ projectId }: { projectId: Id<"projects"> }) {
  const data = useQuery(api.projects.connections, { id: projectId });
  const { go } = useNav();
  const filter = { projectId, channelId: null };

  return (
    <div aria-busy={data === undefined}>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Tile
          Icon={Code2}
          label="Software"
          value={data?.softwareOpen}
          detail={data ? `open · ${data.softwareTotal} total` : ""}
          onClick={() => go({ space: "coding", softwareProjectId: projectId })}
        />
        <Tile
          Icon={ListTodo}
          label="Content to-dos"
          value={data?.contentOpen}
          detail={data ? `open · ${data.contentTotal} total` : ""}
          onClick={() => go({ space: "content", contentTab: "todo", contentFilter: filter })}
        />
        <Tile
          Icon={Bookmark}
          label="References"
          value={data?.references}
          detail="saved"
          onClick={() => go({ space: "content", contentTab: "references", contentFilter: filter })}
        />
      </div>
      {data && data.channels.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[12px] text-muted">Channels</span>
          {data.channels.map((c) => (
            <button
              key={c._id}
              type="button"
              onClick={() =>
                go({
                  space: "content",
                  contentTab: "references",
                  contentFilter: { projectId, channelId: c._id },
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1 text-[12px] text-muted-strong transition-colors hover:border-border-strong hover:text-foreground"
            >
              <ChannelGlyph name={c.name} size={12} />
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Tile({
  Icon,
  label,
  value,
  detail,
  onClick,
}: {
  Icon: typeof Code2;
  label: string;
  value: number | undefined;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col rounded-xl border border-border bg-surface p-3.5 text-left transition-colors hover:border-border-strong hover:bg-surface-raised"
    >
      <span className="flex items-center gap-1.5 text-[12px] font-medium text-muted-strong">
        <Icon size={13} className="text-accent" />
        {label}
        <ArrowRight
          size={13}
          className="ml-auto -translate-x-1 text-muted opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
        />
      </span>
      <span className="mt-2 flex items-baseline gap-1.5">
        {value === undefined ? (
          <span className="h-6 w-8 animate-pulse rounded bg-surface-hover" />
        ) : (
          <span className="font-mono text-[22px] font-semibold tabular-nums text-foreground">{value}</span>
        )}
        <span className="text-[12px] text-muted">{detail}</span>
      </span>
    </button>
  );
}
