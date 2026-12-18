"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { AlertCircle, Film, Link2, Plus, Upload, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/Button";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { CampaignPicker } from "@/components/content/campaigns/CampaignPicker";
import { useIdentity } from "@/lib/identity";
import { ParsedLink, parseLink } from "@/lib/links";
import { formatBytes, uploadKind, useUploadFile, validateUpload } from "@/lib/useUploadFile";
import { FileTypeIcon } from "@/components/comments/CommentImages";
import { ModalShell } from "./ModalShell";
import { providerTint } from "./shared";

export type Placement = {
  campaignId: Id<"campaigns"> | null;
  projectId: Id<"campaignProjects"> | null;
};

const MAX_FILES = 20;

/** "YouTube video", "Instagram reel", "Web page"… for the live link chip. */
function linkKindLabel(link: ParsedLink): string {
  switch (link.provider) {
    case "youtube":
      return link.aspect === "vertical" ? "YouTube Short" : "YouTube video";
    case "instagram":
      return link.aspect === "vertical" ? "Instagram reel" : link.id ? "Instagram post" : "Instagram";
    case "x":
      return link.id ? "X post" : "X";
    case "reddit":
      return link.id ? "Reddit thread" : "Reddit";
    case "linkedin":
      return link.id ? "LinkedIn post" : "LinkedIn";
    case "tiktok":
      return link.id ? "TikTok video" : "TikTok";
    default:
      return "Web page";
  }
}

function shortPath(link: ParsedLink): string {
  try {
    const u = new URL(link.url);
    const rest = `${u.pathname === "/" ? "" : u.pathname}${u.search}`;
    return rest.length > 60 ? `${rest.slice(0, 59)}…` : rest;
  } catch {
    return "";
  }
}

/** Collects files (any type) from a clipboard or drag payload. */
export function filesFrom(data: DataTransfer | null): File[] {
  if (!data) return [];
  const out: File[] = [];
  for (const file of Array.from(data.files ?? [])) out.push(file);
  if (out.length === 0 && data.items) {
    for (const item of Array.from(data.items)) {
      if (item.kind === "file") {
        const f = item.getAsFile();
        if (f) out.push(f);
      }
    }
  }
  return out;
}

/** First URL in a drag / clipboard payload (uri-list first, then plain text). */
export function urlFrom(data: DataTransfer | null): string | null {
  if (!data) return null;
  const uriList = data.getData("text/uri-list");
  const first = uriList
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith("#"));
  const candidate = first || data.getData("text/plain").trim();
  return candidate && parseLink(candidate) ? candidate : null;
}

function fileKey(f: File) {
  return `${f.name}:${f.size}:${f.lastModified}`;
}

/** Local preview of a picked file; the object URL lives exactly as long as the element. */
function FileThumb({ file }: { file: File }) {
  const kind = uploadKind(file);
  const attach = useCallback(
    (el: HTMLImageElement | HTMLVideoElement | null) => {
      if (!el) return;
      const url = URL.createObjectURL(file);
      el.src = kind === "video" ? `${url}#t=0.1` : url;
      return () => URL.revokeObjectURL(url);
    },
    [file, kind],
  );
  if (kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={attach} alt="" className="size-full object-cover" />;
  }
  if (kind === "video") {
    return (
      <>
        <video ref={attach} muted playsInline preload="metadata" className="size-full bg-black object-cover" />
        <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-black/60 px-1 py-0.5 text-[10px] font-medium text-white">
          <Film size={10} />
          Video
        </span>
      </>
    );
  }
  return (
    <div className="flex size-full flex-col items-center justify-center gap-1 bg-surface-hover px-2 text-muted-strong">
      <FileTypeIcon contentType={file.type} name={file.name} size={24} />
      <span className="max-w-full truncate text-[10px] font-medium uppercase tracking-wide text-muted">
        {/\.([a-z0-9]{1,6})$/i.exec(file.name)?.[1] ?? "file"}
      </span>
    </div>
  );
}

/**
 * One compact composer for every way of adding a reference: a smart link field with live
 * provider detection, or a set of pasted / dropped / picked files (images, videos, anything else).
 */
export function ReferenceComposer({
  initialUrl = "",
  initialFiles = [],
  defaultPlacement,
  onClose,
}: {
  initialUrl?: string;
  initialFiles?: File[];
  defaultPlacement: Placement;
  onClose: () => void;
}) {
  const { me } = useIdentity();
  const create = useMutation(api.references.create);
  const { uploadFile } = useUploadFile();

  const [text, setText] = useState(initialUrl);
  const [files, setFiles] = useState<File[]>(() => initialFiles.slice(0, MAX_FILES));
  const [note, setNote] = useState("");
  const [placement, setPlacement] = useState<Placement>(defaultPlacement);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ index: number; total: number; fraction: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = files.length === 0 ? parseLink(text) : null;
  const problems = useMemo(() => files.map((f) => validateUpload(f)), [files]);
  const hasProblem = problems.some(Boolean);
  const canSave = !busy && (files.length > 0 ? !hasProblem : parsed !== null);

  const addFiles = useCallback((incoming: File[]) => {
    if (incoming.length === 0) return;
    setError(null);
    setFiles((prev) => {
      const seen = new Set(prev.map(fileKey));
      const next = [...prev];
      for (const f of incoming) {
        if (!seen.has(fileKey(f))) {
          seen.add(fileKey(f));
          next.push(f);
        }
      }
      return next.slice(0, MAX_FILES);
    });
  }, []);

  const removeFile = (f: File) => setFiles((prev) => prev.filter((x) => x !== f));

  const close = () => {
    if (!busy) onClose();
  };

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    setError(null);
    const common = {
      note: note.trim() || undefined,
      campaignId: placement.campaignId ?? undefined,
      campaignProjectId: placement.projectId ?? undefined,
      addedById: me?._id,
    };
    let done = 0;
    try {
      if (files.length > 0) {
        const total = files.length;
        for (const [index, file] of files.entries()) {
          setProgress({ index, total, fraction: 0 });
          const { fileId, mimeType } = await uploadFile(file, (fraction) =>
            setProgress({ index, total, fraction }),
          );
          await create({
            kind: uploadKind(file),
            storageId: fileId,
            mimeType,
            ...common,
          });
          done++;
        }
      } else if (parsed) {
        await create({ kind: "link", url: parsed.url, ...common });
      }
      onClose();
    } catch (err) {
      // Keep only what still needs saving so a retry never duplicates references.
      if (done > 0) setFiles((prev) => prev.slice(done));
      setError(err instanceof Error ? err.message : "Something went wrong — try again");
      setBusy(false);
      setProgress(null);
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (busy) return;
    const pasted = filesFrom(e.clipboardData);
    if (pasted.length > 0) {
      e.preventDefault();
      addFiles(pasted);
      return;
    }
    // A link pasted outside the link field (e.g. while the note is focused) stays where it is.
  };

  const hasPayload = (e: React.DragEvent) =>
    e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes("text/uri-list");

  const onDragOver = (e: React.DragEvent) => {
    e.stopPropagation();
    if (busy || !hasPayload(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!dragOver) setDragOver(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragOver(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.stopPropagation();
    setDragOver(false);
    if (busy) return;
    const dropped = filesFrom(e.dataTransfer);
    if (dropped.length > 0) {
      e.preventDefault();
      addFiles(dropped);
      return;
    }
    const url = urlFrom(e.dataTransfer);
    if (url && files.length === 0) {
      e.preventDefault();
      setText(url);
    }
  };

  const saveLabel = (() => {
    if (!busy) return files.length > 1 ? `Save ${files.length}` : "Save";
    if (!progress) return "Saving…";
    const pct = Math.round(progress.fraction * 100);
    return progress.total > 1
      ? `Uploading ${progress.index + 1}/${progress.total} · ${pct}%`
      : progress.fraction >= 1
        ? "Saving…"
        : `Uploading ${pct}%`;
  })();

  const overall = progress
    ? (progress.index + progress.fraction) / Math.max(1, progress.total)
    : 0;

  return (
    <ModalShell onClose={close} label="Add reference" panelClassName="max-w-lg max-h-[90dvh]">
      <div
        className={`flex min-h-0 flex-1 flex-col transition-shadow ${dragOver ? "ring-2 ring-inset ring-accent/60" : ""}`}
        onPaste={onPaste}
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void save();
          }
        }}
      >
        {busy && (
          <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-accent-soft">
            <div
              className="h-full bg-accent transition-[width] duration-200"
              style={{ width: `${Math.max(4, overall * 100)}%` }}
            />
          </div>
        )}

        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="font-heading text-[17px] font-bold text-foreground [font-stretch:105%]">Add reference</h2>
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-40"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {files.length === 0 ? (
            <div className="space-y-2.5">
              <div className="relative">
                <Link2
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  autoFocus
                  value={text}
                  disabled={busy}
                  onChange={(e) => {
                    setText(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void save();
                    }
                  }}
                  placeholder="paste the good stuff: YouTube, Instagram, X, Reddit…"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-[13px] text-foreground outline-none transition-colors placeholder:text-muted focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
                />
              </div>

              {parsed ? (
                <div className="animate-fade-up flex items-center gap-2.5 rounded-lg border border-border bg-surface px-2.5 py-2">
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-md"
                    style={{ background: providerTint(parsed.provider, 16) }}
                  >
                    <PlatformIcon platform={parsed.provider} size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-foreground">
                      {linkKindLabel(parsed)}
                    </div>
                    <div className="truncate font-mono text-[11px] text-muted">
                      <span className="text-muted-strong">{parsed.host}</span>
                      {shortPath(parsed)}
                    </div>
                  </div>
                  {parsed.embedUrl && (
                    <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent">
                      Plays inline
                    </span>
                  )}
                </div>
              ) : text.trim() ? (
                <p className="px-0.5 text-[12px] text-muted">
                  Not a link yet. Paste the full thing, https:// and all.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5 text-[12px] text-muted">
                  <span>or</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-muted-strong transition-colors hover:bg-surface-hover hover:text-foreground"
                  >
                    <Upload size={12} />
                    upload images, videos or files
                  </button>
                  <span className="hidden sm:inline">— you can also paste or drop them here</span>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {files.map((f, i) => {
                  const problem = problems[i];
                  return (
                    <div key={fileKey(f)} className="min-w-0 space-y-1">
                      <div
                        className={`group/tile relative aspect-square overflow-hidden rounded-lg border bg-surface-hover ${
                          problem ? "border-danger ring-1 ring-danger/40" : "border-border"
                        }`}
                      >
                        <FileThumb file={f} />
                        {!busy && (
                          <button
                            type="button"
                            onClick={() => removeFile(f)}
                            aria-label={`Remove ${f.name}`}
                            className="absolute right-1 top-1 inline-flex size-6 items-center justify-center rounded-md bg-black/60 text-white opacity-90 transition-opacity hover:bg-black/80 sm:opacity-0 sm:group-hover/tile:opacity-100"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-muted" title={f.name}>
                        <span className="font-mono text-[10.5px]">{formatBytes(f.size)}</span> · {f.name}
                      </div>
                      {problem && (
                        <div className="text-[11px] leading-snug text-danger">{problem}</div>
                      )}
                    </div>
                  );
                })}
                {!busy && files.length < MAX_FILES && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex aspect-square flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong text-[11px] font-medium text-muted transition-colors hover:border-accent/60 hover:bg-surface-hover hover:text-foreground"
                  >
                    <Plus size={16} />
                    Add more
                  </button>
                )}
              </div>
              {files.length > 1 && (
                <p className="text-[12px] text-muted">
                  Each file is saved as its own reference with the note and campaign below.
                </p>
              )}
              {hasProblem && (
                <p className="text-[12px] font-medium text-danger">
                  Remove the files marked in red to continue.
                </p>
              )}
            </div>
          )}

          <textarea
            autoFocus={files.length > 0}
            value={note}
            disabled={busy}
            onChange={(e) => setNote(e.target.value)}
            placeholder="why this one? (optional, but future you will ask)"
            rows={3}
            className="block w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-[13px] leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted focus:border-accent/60 focus:ring-2 focus:ring-accent/15"
          />

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger">
              <AlertCircle size={14} className="mt-px shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
          <div className="min-w-0">
            <CampaignPicker
              campaignId={placement.campaignId}
              projectId={placement.projectId}
              onChange={setPlacement}
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void save()}
              disabled={!canSave}
              title="Save (⌘↵)"
              className="min-w-[72px] tabular-nums"
            >
              {saveLabel}
            </Button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
    </ModalShell>
  );
}
