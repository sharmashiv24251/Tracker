"use client";

import { Code2, HardDrive, PenLine, Shapes } from "lucide-react";
import { Space, useNav } from "@/lib/nav";

export const SPACES: { id: Space; label: string; subline: string; Icon: typeof Code2 }[] = [
  { id: "coding", label: "Coding", subline: "Tasks & the board", Icon: Code2 },
  { id: "content", label: "Content", subline: "References, to-dos & recipes", Icon: PenLine },
  { id: "whiteboard", label: "Whiteboard", subline: "Think out loud, in shapes", Icon: Shapes },
  { id: "drive", label: "Drive", subline: "Files we all need, in one place", Icon: HardDrive },
];

/** Segmented Coding · Content · Whiteboard · Drive control. Icons only below `md`. */
export function SpaceSwitcher() {
  const { space, go } = useNav();

  return (
    <div
      role="tablist"
      aria-label="Space"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
    >
      {SPACES.map(({ id, label, Icon }) => {
        const active = space === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={label}
            title={label}
            onClick={() => go({ space: id })}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium transition-colors md:px-3 ${
              active
                ? "bg-accent-soft text-accent"
                : "text-muted-strong hover:bg-surface-hover hover:text-foreground"
            }`}
          >
            <Icon size={14} />
            <span className="hidden md:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
