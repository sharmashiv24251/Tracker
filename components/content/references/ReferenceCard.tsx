"use client";

import { memo } from "react";
import { MessageCircle } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { CampaignLabel } from "@/components/content/campaigns/CampaignPicker";
import { firstName } from "@/lib/identity";
import { CardMedia } from "./ReferenceMedia";
import { ReferenceItem, describeReference } from "./shared";
import { fullDate, relativeTime } from "./time";

export const ReferenceCard = memo(function ReferenceCard({
  item,
  now,
  onOpen,
  dense = false,
}: {
  item: ReferenceItem;
  now: number;
  onOpen: (item: ReferenceItem) => void;
  /** Densest grid level: tighter text block (title, 1-line note, compact meta). */
  dense?: boolean;
}) {
  const display = describeReference(item);
  const comments = item.commentCount ?? 0;
  const showByline = display.byline && display.byline !== display.title;

  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className="@container group animate-fade-up card-shadow block w-full overflow-hidden rounded-xl border border-border bg-surface text-left transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg hover:shadow-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:translate-y-0 active:scale-[0.99]"
    >
      <CardMedia key={item.thumbUrl ?? item.mediaUrl ?? ""} item={item} display={display} />

      <div className={dense ? "space-y-1.5 px-2.5 pb-2.5 pt-2" : "space-y-2 px-3 pb-3 pt-2.5"}>
        <div className="space-y-0.5">
          <h3
            className={`line-clamp-2 font-medium leading-snug ${dense ? "text-[12.5px]" : "text-[13px]"} ${
              display.titleIsFallback ? "text-muted-strong" : "text-foreground"
            }`}
          >
            {display.title}
          </h3>
          {showByline && !dense && (
            <p className="truncate text-[12px] text-muted">{display.byline}</p>
          )}
        </div>

        {item.note && (
          <p
            className={`whitespace-pre-line text-[12px] leading-relaxed text-muted-strong ${
              dense ? "line-clamp-1" : "line-clamp-3"
            }`}
          >
            {item.note}
          </p>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <div className="flex min-w-0 flex-1">
            <CampaignLabel campaign={item.campaign} project={item.campaignProject} />
          </div>
          {comments > 0 && (
            <span
              className="inline-flex shrink-0 items-center gap-1 font-mono text-[10.5px] font-medium tabular-nums text-muted"
              title={`${comments} comment${comments === 1 ? "" : "s"}`}
            >
              <MessageCircle size={12} />
              {comments}
            </span>
          )}
          <span
            className="shrink-0 font-mono text-[10.5px] tabular-nums text-muted"
            title={fullDate(item._creationTime)}
          >
            {relativeTime(item._creationTime, now)}
          </span>
          {item.addedBy && (
            <span title={`Added by ${firstName(item.addedBy.name)}`} className="shrink-0">
              <Avatar name={item.addedBy.name} size="xs" className="ring-0" />
            </span>
          )}
        </div>
      </div>
    </button>
  );
});
