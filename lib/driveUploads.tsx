"use client";

import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useIdentity } from "./identity";
import { UploadOptions, isUploadCancelled, useUpload, validateUpload } from "./upload";
import { DroppedFile } from "./dropEntries";

/**
 * Drive upload queue. Mounted once above every space (app/page.tsx), so uploads keep running
 * while the user moves between folders or spaces. At most `CONCURRENCY` files upload at a
 * time; the rest wait in the queue. Each file: createUpload → PUT (XHR progress) → finalize →
 * drive.addFile.
 */

const CONCURRENCY = 3;

export type UploadStatus = "queued" | "uploading" | "finishing" | "done" | "failed" | "cancelled";

export type DriveUpload = {
  id: string;
  file: File;
  name: string;
  size: number;
  folderId: Id<"driveFolders"> | null;
  /** Destination shown in the panel ("Drive" for the root). */
  folderName: string;
  status: UploadStatus;
  /** 0..1 */
  progress: number;
  error: string | null;
  /** Failed for a reason a retry can't fix (too large, empty). */
  fatal: boolean;
};

export type Destination = { folderId: Id<"driveFolders"> | null; folderName: string };

type Deps = {
  upload: ReturnType<typeof useUpload>;
  addFile: (args: {
    fileId: Id<"files">;
    name: string;
    folderId?: Id<"driveFolders">;
    createdById: Id<"people">;
  }) => Promise<Id<"driveFiles">>;
  discard: (args: { fileId: Id<"files"> }) => Promise<null>;
  createFolder: (args: {
    name: string;
    parentId?: Id<"driveFolders">;
    createdById: Id<"people">;
    autoRename?: boolean;
  }) => Promise<Id<"driveFolders">>;
  meId: Id<"people"> | null;
};

/** Convex wraps server errors ("[CONVEX M(...)] … Uncaught Error: X at …"); keep just X. */
export function errorText(err: unknown, fallback = "Something went wrong — try again"): string {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!message) return fallback;
  const m = message.match(/Uncaught Error:\s*([^\n]+?)(?:\s+at\s|\n|$)/);
  return (m?.[1] ?? message).trim() || fallback;
}

let nextId = 0;

class UploadQueue {
  items: DriveUpload[] = [];
  /** Folders still being created for a folder drop. */
  creatingFolders = 0;
  deps: Deps | null = null;
  private listeners = new Set<() => void>();
  private controllers = new Map<string, AbortController>();
  private snapshot: { items: DriveUpload[]; creatingFolders: number } = {
    items: [],
    creatingFolders: 0,
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  setDeps(deps: Deps) {
    this.deps = deps;
  }

  private emit() {
    this.snapshot = { items: this.items, creatingFolders: this.creatingFolders };
    this.listeners.forEach((l) => l());
  }

  private patch(id: string, patch: Partial<DriveUpload>) {
    this.items = this.items.map((it) => (it.id === id ? { ...it, ...patch } : it));
    this.emit();
  }

  private get(id: string) {
    return this.items.find((it) => it.id === id);
  }

  add(files: DroppedFile[], dest: Destination, folderFor?: (dirs: string[]) => Destination) {
    const added: DriveUpload[] = files.map(({ file, dirs }) => {
      const target = folderFor && dirs.length > 0 ? folderFor(dirs) : dest;
      const problem = validateUpload(file, "drive");
      return {
        id: `u${++nextId}`,
        file,
        name: file.name || "Untitled",
        size: file.size,
        folderId: target.folderId,
        folderName: target.folderName,
        status: problem ? "failed" : "queued",
        progress: 0,
        error: problem,
        fatal: problem !== null,
      };
    });
    if (added.length === 0) return;
    this.items = [...this.items, ...added];
    this.emit();
    this.pump();
  }

  /** Recreates dropped folders under `dest`, then queues their files into them. */
  async addTree(files: DroppedFile[], dirs: string[][], dest: Destination) {
    const deps = this.deps;
    const meId = deps?.meId;
    const created = new Map<string, Destination>();
    const keyOf = (path: string[]) => path.join("\u0000");
    // Every folder path (and its prefixes), shallowest first.
    const all = new Map<string, string[]>();
    for (const path of [...dirs, ...files.map((f) => f.dirs)]) {
      for (let i = 1; i <= path.length; i++) all.set(keyOf(path.slice(0, i)), path.slice(0, i));
    }
    const ordered = [...all.values()].sort((a, b) => a.length - b.length);

    if (deps && meId && ordered.length > 0) {
      this.creatingFolders = ordered.length;
      this.emit();
      for (const path of ordered) {
        const parent = path.length > 1 ? (created.get(keyOf(path.slice(0, -1))) ?? dest) : dest;
        try {
          const folderId = await deps.createFolder({
            name: path[path.length - 1],
            parentId: parent.folderId ?? undefined,
            createdById: meId,
            autoRename: true,
          });
          created.set(keyOf(path), { folderId, folderName: path[path.length - 1] });
        } catch (err) {
          // Can't create it (bad name…): its files go into the nearest folder that exists.
          console.error("Couldn't create folder", path, err);
          created.set(keyOf(path), parent);
        }
        this.creatingFolders -= 1;
        this.emit();
      }
      this.creatingFolders = 0;
    }
    this.add(files, dest, (path) => created.get(keyOf(path)) ?? dest);
  }

  cancel(id: string) {
    const item = this.get(id);
    if (!item) return;
    if (item.status === "queued") {
      this.patch(id, { status: "cancelled" });
    } else if (item.status === "uploading") {
      this.controllers.get(id)?.abort();
    }
  }

  cancelAll() {
    for (const item of this.items) this.cancel(item.id);
  }

  retry(id: string) {
    const item = this.get(id);
    if (!item || item.fatal || (item.status !== "failed" && item.status !== "cancelled")) return;
    this.patch(id, { status: "queued", progress: 0, error: null });
    this.pump();
  }

  clearFinished() {
    this.items = this.items.filter(
      (it) => it.status === "queued" || it.status === "uploading" || it.status === "finishing",
    );
    this.emit();
  }

  private pump() {
    let active = this.items.filter(
      (it) => it.status === "uploading" || it.status === "finishing",
    ).length;
    for (const item of this.items) {
      if (active >= CONCURRENCY) break;
      if (item.status !== "queued") continue;
      active += 1;
      void this.run(item.id);
    }
  }

  private async run(id: string) {
    const item = this.get(id);
    const deps = this.deps;
    if (!item) return;
    if (!deps?.meId) {
      this.patch(id, { status: "failed", error: "Choose who you are first" });
      return;
    }
    const meId = deps.meId;
    const controller = new AbortController();
    this.controllers.set(id, controller);
    this.patch(id, { status: "uploading", progress: 0, error: null });

    let lastReported = 0;
    const options: UploadOptions = {
      signal: controller.signal,
      onStage: (stage) => {
        if (stage === "finishing") this.patch(id, { status: "finishing", progress: 1 });
      },
    };
    try {
      const uploaded = await deps.upload(
        item.file,
        (fraction) => {
          // Re-render at most every half percent.
          if (fraction - lastReported >= 0.005 || fraction >= 1) {
            lastReported = fraction;
            if (this.get(id)?.status === "uploading") this.patch(id, { progress: fraction });
          }
        },
        undefined,
        options,
      );
      try {
        await deps.addFile({
          fileId: uploaded.fileId,
          name: item.name,
          folderId: item.folderId ?? undefined,
          createdById: meId,
        });
      } catch (err) {
        // Don't leave an orphaned object in the bucket.
        deps.discard({ fileId: uploaded.fileId }).catch(() => {});
        throw err;
      }
      this.patch(id, { status: "done", progress: 1 });
    } catch (err) {
      if (isUploadCancelled(err)) {
        this.patch(id, { status: "cancelled", error: null });
      } else {
        console.error("Drive upload failed:", err);
        this.patch(id, { status: "failed", error: errorText(err, "Upload failed — try again") });
      }
    } finally {
      this.controllers.delete(id);
      this.pump();
    }
  }
}

/** The queue itself is stable, so components that only start uploads never re-render. */
const UploadsContext = createContext<UploadQueue | null>(null);

function isBusy(snapshot: { items: DriveUpload[]; creatingFolders: number }) {
  return (
    snapshot.creatingFolders > 0 ||
    snapshot.items.some(
      (it) => it.status === "queued" || it.status === "uploading" || it.status === "finishing",
    )
  );
}

export function DriveUploadProvider({ children }: { children: ReactNode }) {
  const [queue] = useState(() => new UploadQueue());
  const upload = useUpload("drive");
  const addFile = useMutation(api.drive.addFile);
  const discard = useMutation(api.drive.discardUpload);
  const createFolder = useMutation(api.drive.createFolder);
  const { me } = useIdentity();
  const meId = me?._id ?? null;

  useEffect(() => {
    queue.setDeps({ upload, addFile, discard, createFolder, meId });
  }, [queue, upload, addFile, discard, createFolder, meId]);

  const busy = useSyncExternalStore(
    queue.subscribe,
    () => isBusy(queue.getSnapshot()),
    () => false,
  );

  // Leaving the page would kill the uploads: ask first.
  useEffect(() => {
    if (!busy) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [busy]);

  return <UploadsContext.Provider value={queue}>{children}</UploadsContext.Provider>;
}

function useQueue(): UploadQueue {
  const queue = useContext(UploadsContext);
  if (!queue) throw new Error("Drive uploads must be used inside <DriveUploadProvider>");
  return queue;
}

/** Stable upload actions (no re-render on progress): for the Drive listing. */
export function useDriveUploadActions() {
  const queue = useQueue();
  return useMemo(
    () => ({
      upload: (files: DroppedFile[], dest: Destination) => queue.add(files, dest),
      uploadTree: (files: DroppedFile[], dirs: string[][], dest: Destination) =>
        queue.addTree(files, dirs, dest),
      cancel: (id: string) => queue.cancel(id),
      cancelAll: () => queue.cancelAll(),
      retry: (id: string) => queue.retry(id),
      clearFinished: () => queue.clearFinished(),
    }),
    [queue],
  );
}

/** The queue's items plus its actions: re-renders on every progress tick (upload panel). */
export function useDriveUploads() {
  const queue = useQueue();
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  const actions = useDriveUploadActions();
  return useMemo(
    () => ({ items: snapshot.items, creatingFolders: snapshot.creatingFolders, ...actions }),
    [snapshot, actions],
  );
}
