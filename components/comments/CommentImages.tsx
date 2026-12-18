"use client";

import { useState } from "react";
import {
  Download,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  ImageOff,
  Loader2,
  Play,
} from "lucide-react";
import { ImageLightbox, LightboxImage } from "@/components/ImageLightbox";
import { FileRef, fileKind, formatBytes, useDownloadFile } from "@/lib/upload";

export type Attachment = {
  id: string;
  /** Original. */
  url: string | null;
  /** Display copy (images); falls back to `url`. */
  previewUrl?: string | null;
  contentType?: string | null;
  name?: string | null;
  size?: number | null;
};

/** Attachment ids are stored file ids (also on optimistic comments: uploads finish first). */
function storedId(id: string): FileRef {
  return id as FileRef;
}

/** Type icon for a generic file chip. */
export function FileTypeIcon({
  contentType,
  name,
  size = 16,
  className = "text-muted-strong",
}: {
  contentType?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const type = contentType ?? "";
  const ext = /\.([a-z0-9]+)$/i.exec(name ?? "")?.[1]?.toLowerCase() ?? "";
  const Icon = type.startsWith("image/")
    ? FileImage
    : type.startsWith("video/")
      ? FileVideo
      : type.startsWith("audio/")
        ? FileAudio
        : /zip|compressed|tar|rar|7z|gzip/.test(type) ||
            ["zip", "rar", "7z", "gz", "tar"].includes(ext)
          ? FileArchive
          : /sheet|excel|csv/.test(type) || ["xls", "xlsx", "csv", "numbers"].includes(ext)
            ? FileSpreadsheet
            : /json|javascript|typescript|xml|html|x-sh/.test(type)
              ? FileCode
              : type === "application/pdf" ||
                  type.startsWith("text/") ||
                  /word|document|rtf/.test(type)
                ? FileText
                : FileIcon;
  return <Icon size={size} className={`shrink-0 ${className}`} />;
}

/** Download button for a stored file: the original, under its original filename. */
export function DownloadButton({
  fileId,
  url,
  className = "",
  label = "Download",
  showLabel = false,
}: {
  fileId?: FileRef;
  url?: string | null;
  className?: string;
  label?: string;
  showLabel?: boolean;
}) {
  const downloadFile = useDownloadFile();
  const [busy, setBusy] = useState(false);
  const onClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!fileId) {
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    setBusy(true);
    try {
      await downloadFile(fileId);
    } catch (err) {
      console.error("Download failed:", err);
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={(e) => void onClick(e)}
      disabled={busy || (!fileId && !url)}
      aria-label={label}
      title={label}
      className={className}
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
      {showLabel && <span>{label}</span>}
    </button>
  );
}

/**
 * A comment's attachments. Images and videos form a media grid (one shows larger at its
 * natural aspect; several form square tiles) that opens the viewer, where each can be
 * downloaded; other files are compact chips with a download button.
 */
export function CommentImages({
  images,
  className = "",
}: {
  images: Attachment[];
  className?: string;
}) {
  const [viewerId, setViewerId] = useState<string | null>(null);
  // Unknown type (e.g. a missing legacy file) counts as media, as before.
  const isFile = (a: Attachment) => !!a.contentType && fileKind(a.contentType) === "file";
  const media = images.filter((a) => !isFile(a));
  const files = images.filter(isFile);
  const viewable: LightboxImage[] = media.flatMap((a) =>
    a.url
      ? [
          {
            id: a.id,
            url: a.url,
            fileId: storedId(a.id),
            kind: fileKind(a.contentType) === "video" ? ("video" as const) : ("image" as const),
          },
        ]
      : [],
  );
  const viewerIndex = viewerId ? viewable.findIndex((i) => i.id === viewerId) : -1;
  const single = media.length === 1;
  const cols = media.length === 2 || media.length === 4 ? 2 : 3;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {media.length > 0 && (
        <div
          className={
            single
              ? "max-w-[260px]"
              : `grid gap-1.5 ${cols === 2 ? "max-w-[220px] grid-cols-2" : "max-w-[300px] grid-cols-3"}`
          }
        >
          {media.map((img, i) => {
            const isVideo = fileKind(img.contentType) === "video";
            if (!img.url) {
              return (
                <div
                  key={`${img.id}-${i}`}
                  title="Unavailable"
                  className={`flex items-center justify-center rounded-lg border border-border bg-surface-hover text-muted ${
                    single ? "h-24 w-32" : "aspect-square w-full"
                  }`}
                >
                  <ImageOff size={16} />
                </div>
              );
            }
            return (
              <button
                key={`${img.id}-${i}`}
                type="button"
                onClick={() => setViewerId(img.id)}
                aria-label={`Open ${isVideo ? "video" : "image"} ${i + 1} of ${media.length}`}
                className={`relative block overflow-hidden rounded-lg border border-border bg-surface-hover transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  single ? (isVideo ? "w-full" : "max-w-full") : "aspect-square w-full"
                }`}
              >
                {isVideo ? (
                  <>
                    <video
                      src={`${img.url}#t=0.1`}
                      preload="metadata"
                      muted
                      playsInline
                      className={`pointer-events-none block bg-black ${
                        single ? "max-h-[220px] w-full object-cover" : "size-full object-cover"
                      }`}
                    />
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="flex size-8 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/20">
                        <Play size={14} className="translate-x-px fill-current" />
                      </span>
                    </span>
                  </>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img.previewUrl ?? img.url}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    className={
                      single ? "block max-h-[320px] w-auto max-w-full" : "size-full object-cover"
                    }
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {files.map((f, i) => (
        <div
          key={`${f.id}-${i}`}
          className="flex max-w-[300px] items-center gap-2.5 rounded-lg border border-border bg-surface px-2.5 py-2"
        >
          <FileTypeIcon contentType={f.contentType} name={f.name} size={18} />
          <div className="min-w-0 flex-1">
            <div
              className="truncate text-[12.5px] font-medium text-foreground"
              title={f.name ?? undefined}
            >
              {f.name || "File"}
            </div>
            {typeof f.size === "number" && (
              <div className="text-[11px] text-muted">{formatBytes(f.size)}</div>
            )}
          </div>
          <DownloadButton
            fileId={storedId(f.id)}
            url={f.url}
            label={`Download ${f.name || "file"}`}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
          />
        </div>
      ))}

      <ImageLightbox
        images={viewable}
        index={viewerIndex >= 0 ? viewerIndex : null}
        onIndexChange={(i) => setViewerId(viewable[i]?.id ?? null)}
        onClose={() => setViewerId(null)}
      />
    </div>
  );
}
