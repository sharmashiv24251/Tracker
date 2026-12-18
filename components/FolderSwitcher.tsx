"use client";

import { useSyncExternalStore } from "react";
import { Code2, PenLine } from "lucide-react";

export type Folder = "coding" | "content";

const STORAGE_KEY = "tack:folder";
const DEFAULT_FOLDER: Folder = "coding";

const FOLDERS: { id: Folder; label: string; Icon: typeof Code2 }[] = [
  { id: "coding", label: "Coding", Icon: Code2 },
  { id: "content", label: "Content", Icon: PenLine },
];

// --- Persistence: a tiny localStorage-backed external store ---------------

const listeners = new Set<() => void>();

function readFolder(): Folder {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "content" || value === "coding" ? value : DEFAULT_FOLDER;
  } catch {
    return DEFAULT_FOLDER;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep other tabs in sync too.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function setFolder(folder: Folder) {
  try {
    window.localStorage.setItem(STORAGE_KEY, folder);
  } catch {
    // Storage unavailable (private mode etc.) — nothing to persist.
  }
  listeners.forEach((l) => l());
}

/**
 * The currently open top-level folder, remembered across reloads.
 * The server snapshot is always the default, so hydration never mismatches;
 * React swaps in the stored value right after hydrating.
 */
export function useFolder(): [Folder, (folder: Folder) => void] {
  const folder = useSyncExternalStore(subscribe, readFolder, () => DEFAULT_FOLDER);
  return [folder, setFolder];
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
