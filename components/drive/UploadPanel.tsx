"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCw,
  X,
} from "lucide-react";
import { DriveUpload, useDriveUploads } from "@/lib/driveUploads";
import { formatBytes } from "@/lib/upload";
import { useNav } from "@/lib/nav";
import { FileTypeIcon } from "./shared";

const ACTIVE = new Set(["queued", "uploading", "finishing"]);

/**
 * Upload progress, docked bottom-right (full width on phones), like Google Drive's. Rendered
 * above every space so a running batch stays visible wherever the user goes.
 */
export function UploadPanel() {
  const { items, creatingFolders, cancel, cancelAll, retry, clearFinished } = useDriveUploads();
  const { go } = useNav();
  const [collapsed, setCollapsed] = useState(false);

  if (items.length === 0 && creatingFolders === 0) return null;

  const counted = items.filter((it) => it.status !== "cancelled");
  const done = counted.filter((it) => it.status === "done").length;
  const failed = counted.filter((it) => it.status === "failed").length;
  const active = items.filter((it) => ACTIVE.has(it.status));
  const inFlight = active.filter((it) => it.status !== "queued").length;
  const busy = active.length > 0 || creatingFolders > 0;

  // Overall progress by bytes over everything still counted (failed files count as 0).
  const live = counted.filter((it) => it.status !== "failed");
  const total = live.reduce((s, it) => s + it.size, 0);
  const sent = live.reduce((s, it) => s + it.size * (it.status === "done" ? 1 : it.progress), 0);
  const percent = total > 0 ? Math.floor((sent / total) * 100) : 0;

  const title = creatingFolders > 0
    ? `Creating folders… ${creatingFolders} left`
    : busy
      ? `Uploading ${Math.min(done + inFlight, counted.length)} of ${counted.length} · ${percent}%`
      : failed > 0
        ? `${done} uploaded · ${failed} failed`
        : done > 0
          ? `${done} ${done === 1 ? "file" : "files"} landed`
          : "Uploads called off";

  return (
    <div className="fixed inset-x-2 bottom-2 z-40 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[380px]">
      <section
        aria-label="Uploads"
        className="card-shadow-lg overflow-hidden rounded-2xl border border-border bg-surface-raised"
      >
        <header className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
          <div className="flex size-6 shrink-0 items-center justify-center">
            {busy ? (
              <Loader2 size={16} className="animate-spin text-accent" />
            ) : failed > 0 ? (
              <AlertCircle size={16} className="text-danger" />
            ) : (
              <span className="flex size-5 items-center justify-center rounded-full bg-status-done text-white">
                <Check size={12} strokeWidth={3} />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 truncate font-heading text-[14px] font-semibold tabular-nums tracking-tight text-foreground" aria-live="polite">
            {title}
          </div>
          {busy && active.length > 0 && !collapsed && (
            <button
              type="button"
              onClick={cancelAll}
              className="shrink-0 rounded-md px-2 py-1 text-[12px] font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
            >
              Cancel all
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="shrink-0 rounded-md p-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            aria-label={collapsed ? "Expand uploads" : "Collapse uploads"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {!busy && (
            <button
              type="button"
              onClick={clearFinished}
              className="shrink-0 rounded-md p-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
              aria-label="Close uploads"
            >
              <X size={16} />
            </button>
          )}
        </header>

        {busy && (
          <div className="h-0.5 bg-surface-hover">
            <div
              className="h-full bg-accent transition-[width] duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}

        {!collapsed && (
          <ul className="column-scroll max-h-[min(50vh,340px)] overflow-y-auto py-1">
            {items.map((item) => (
              <UploadRow
                key={item.id}
                item={item}
                onCancel={() => cancel(item.id)}
                onRetry={() => retry(item.id)}
                onOpenFolder={() => go({ space: "drive", driveFolderId: item.folderId })}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function UploadRow({
  item,
  onCancel,
  onRetry,
  onOpenFolder,
}: {
  item: DriveUpload;
  onCancel: () => void;
  onRetry: () => void;
  onOpenFolder: () => void;
}) {
  const pct = Math.floor(item.progress * 100);
  const showBar = item.status === "uploading" || item.status === "finishing";

  let state: React.ReactNode;
  switch (item.status) {
    case "queued":
      state = <span className="text-muted">In line</span>;
      break;
    case "uploading":
      state = <span className="font-mono tabular-nums text-accent">{pct}%</span>;
      break;
    case "finishing":
      state = <span className="text-accent">Finishing…</span>;
      break;
    case "done":
      state = (
        <button
          type="button"
          onClick={onOpenFolder}
          className="truncate text-muted hover:text-foreground hover:underline"
          title={`Open ${item.folderName}`}
        >
          in {item.folderName}
        </button>
      );
      break;
    case "failed":
      state = <span className="text-danger">{item.error ?? "Upload failed"}</span>;
      break;
    case "cancelled":
      state = <span className="text-muted">Cancelled</span>;
      break;
  }

  return (
    <li className="group flex items-center gap-2.5 px-3.5 py-2">
      <FileTypeIcon name={item.name} contentType={item.file.type} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span
            className={`min-w-0 flex-1 truncate text-[13px] ${
              item.status === "cancelled" ? "text-muted line-through" : "text-foreground"
            }`}
            title={item.name}
          >
            {item.name}
          </span>
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">
            {formatBytes(item.size)}
          </span>
        </div>
        {showBar ? (
          <div className="mt-1.5 flex items-center gap-2">
            <div
              className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-hover"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={`Uploading ${item.name}`}
            >
              <div
                className={`h-full rounded-full bg-accent transition-[width] duration-200 ${
                  item.status === "finishing" ? "animate-pulse" : ""
                }`}
                style={{ width: `${Math.max(2, pct)}%` }}
              />
            </div>
            <span className="w-16 shrink-0 text-right text-[11px] font-medium">{state}</span>
          </div>
        ) : (
          <div className="mt-0.5 flex min-w-0 text-[11px] leading-snug">{state}</div>
        )}
      </div>
      <div className="flex w-7 shrink-0 justify-end">
        {(item.status === "queued" || item.status === "uploading") && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md p-1 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            aria-label={`Cancel ${item.name}`}
            title="Cancel"
          >
            <X size={14} />
          </button>
        )}
        {item.status === "finishing" && <Loader2 size={14} className="m-1 animate-spin text-muted" />}
        {item.status === "done" && (
          <span className="m-0.5 flex size-5 items-center justify-center rounded-full bg-status-done text-white">
            <Check size={12} strokeWidth={3} />
          </span>
        )}
        {(item.status === "failed" || item.status === "cancelled") && !item.fatal && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md p-1 text-muted transition-colors hover:bg-surface-hover hover:text-foreground"
            aria-label={`Retry ${item.name}`}
            title="Retry"
          >
            <RotateCw size={14} />
          </button>
        )}
        {item.status === "failed" && item.fatal && (
          <AlertCircle size={15} className="m-1 text-danger" />
        )}
      </div>
    </li>
  );
}
