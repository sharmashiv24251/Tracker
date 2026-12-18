"use client";

import { useState } from "react";
import { Code2, PenLine } from "lucide-react";

export type Folder = "coding" | "content";

export const FOLDERS: { id: Folder; label: string; Icon: typeof Code2 }[] = [
  { id: "coding", label: "Coding", Icon: Code2 },
  { id: "content", label: "Content", Icon: PenLine },
];

/**
 * The currently open top-level folder. Held in memory only, so every fresh load
 * starts at the welcome portal (`null`) on both server and client.
 */
export function useFolder(): [Folder | null, (folder: Folder | null) => void] {
  return useState<Folder | null>(null);
}

// --- UI ---------------------------------------------------------------------

export function FolderSwitcher({
  value,
  onChange,
}: {
  value: Folder;
  onChange: (folder: Folder) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Folder"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5"
    >
      {FOLDERS.map(({ id, label, Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-[13px] font-medium transition-colors ${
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
  );
}
