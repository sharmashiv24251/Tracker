"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { ChevronRight, Folder, HardDrive, Loader2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { errorText } from "@/lib/driveUploads";

type TreeFolder = { _id: Id<"driveFolders">; name: string; parentId: Id<"driveFolders"> | null };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * "Move to…" picker: the folder tree with "Drive" (root) on top. The moved folder and its
 * subfolders can't be picked, nor the item's current location.
 */
export function MoveDialog({
  name,
  movingFolderId,
  currentParentId,
  onMove,
  onClose,
}: {
  name: string;
  /** Set when a folder is being moved (it and its subtree are not valid targets). */
  movingFolderId: Id<"driveFolders"> | null;
  currentParentId: Id<"driveFolders"> | null;
  onMove: (target: Id<"driveFolders"> | null) => Promise<void>;
  onClose: () => void;
}) {
  const tree = useQuery(api.drive.folderTree);
  const [selected, setSelected] = useState<Id<"driveFolders"> | null | undefined>(undefined);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { children, blocked } = useMemo(() => {
    const byParent = new Map<string, TreeFolder[]>();
    const ids = new Set((tree ?? []).map((f) => f._id as string));
    for (const f of tree ?? []) {
      // Folders whose parent is gone (being deleted) are left out.
      if (f.parentId && !ids.has(f.parentId)) continue;
      const key = f.parentId ?? "root";
      byParent.set(key, [...(byParent.get(key) ?? []), f]);
    }
    for (const list of byParent.values()) list.sort((a, b) => collator.compare(a.name, b.name));
    const blocked = new Set<string>();
    if (movingFolderId) {
      const stack: string[] = [movingFolderId];
      while (stack.length) {
        const id = stack.pop()!;
        blocked.add(id);
        for (const c of byParent.get(id) ?? []) stack.push(c._id);
      }
    }
    return { children: byParent, blocked };
  }, [tree, movingFolderId]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const canPick = selected !== undefined && selected !== currentParentId;

  const submit = async () => {
    if (!canPick || selected === undefined) return;
    setBusy(true);
    setError(null);
    try {
      await onMove(selected);
      onClose();
    } catch (err) {
      setError(errorText(err, "Couldn't move it — try again"));
      setBusy(false);
    }
  };

  const renderLevel = (parentKey: string, depth: number): React.ReactNode =>
    (children.get(parentKey) ?? []).map((f) => {
      const isBlocked = blocked.has(f._id);
      const hasKids = (children.get(f._id)?.length ?? 0) > 0;
      const open = expanded.has(f._id);
      const isSelected = selected === f._id;
      return (
        <div key={f._id}>
          <div
            className={`flex items-center rounded-lg ${
              isSelected ? "bg-accent-soft" : isBlocked ? "" : "hover:bg-surface-hover"
            }`}
            style={{ paddingLeft: 4 + depth * 16 }}
          >
            <button
              type="button"
              onClick={() => toggle(f._id)}
              className={`flex size-6 shrink-0 items-center justify-center rounded text-muted ${
                hasKids ? "hover:text-foreground" : "invisible"
              }`}
              aria-label={open ? `Collapse ${f.name}` : `Expand ${f.name}`}
              tabIndex={hasKids ? 0 : -1}
            >
              <ChevronRight size={14} className={`transition-transform ${open ? "rotate-90" : ""}`} />
            </button>
            <button
              type="button"
              disabled={isBlocked}
              onClick={() => setSelected(f._id)}
              onDoubleClick={() => hasKids && toggle(f._id)}
              className={`flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-40 ${
                isSelected ? "font-medium text-accent" : "text-foreground"
              }`}
            >
              <Folder size={15} className={isSelected ? "text-accent" : "text-muted-strong"} />
              <span className="truncate">{f.name}</span>
              {f._id === currentParentId && (
                <span className="ml-auto shrink-0 font-mono text-[11px] text-muted">you are here</span>
              )}
            </button>
          </div>
          {open && renderLevel(f._id, depth + 1)}
        </div>
      );
    });

  return (
    <Modal open onClose={onClose} title={`Move “${name}”`} maxWidthClassName="max-w-md" z={60}>
      <div className="flex max-h-[60vh] flex-col">
        <div className="column-scroll min-h-[200px] flex-1 overflow-y-auto p-2">
          <button
            type="button"
            onClick={() => setSelected(null)}
            className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] ${
              selected === null
                ? "bg-accent-soft font-medium text-accent"
                : "text-foreground hover:bg-surface-hover"
            }`}
          >
            <HardDrive size={15} className={selected === null ? "text-accent" : "text-muted-strong"} />
            Drive
            {currentParentId === null && (
              <span className="ml-auto font-mono text-[11px] font-normal text-muted">you are here</span>
            )}
          </button>
          {tree === undefined ? (
            <div className="flex items-center gap-2 px-3 py-3 text-[13px] text-muted">
              <Loader2 size={14} className="animate-spin" /> Loading folders…
            </div>
          ) : (
            renderLevel("root", 1)
          )}
        </div>
        {error && <p className="px-5 pb-1 text-[12px] text-danger">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!canPick || busy} onClick={() => void submit()}>
            {busy && <Loader2 size={14} className="animate-spin" />}
            Move here
          </Button>
        </div>
      </div>
    </Modal>
  );
}
