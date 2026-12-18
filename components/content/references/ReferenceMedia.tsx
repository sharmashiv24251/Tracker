"use client";

import { useState } from "react";
import { ExternalLink, File as FileGlyph, Film, ImageIcon, Play } from "lucide-react";
import { DownloadButton, FileTypeIcon } from "@/components/comments/CommentImages";
import { formatBytes } from "@/lib/upload";
import { PlatformIcon } from "@/components/ui/PlatformIcon";
import { PROVIDER_LABEL, Provider } from "@/lib/links";
import { ReferenceDisplay, ReferenceItem, isVideoLink, providerTint } from "./shared";

// ---------------------------------------------------------------- small bits

/** Brand glyph chip that sits over the media's top-left corner. */
export function ProviderBadge({ provider }: { provider: Provider }) {
  return (
    <span
      title={PROVIDER_LABEL[provider]}
      className="pointer-events-none absolute left-2 top-2 inline-flex size-6 items-center justify-center rounded-md bg-surface/90 text-foreground shadow-sm ring-1 ring-black/5 backdrop-blur-sm dark:ring-white/10"
    >
      <PlatformIcon platform={provider} size={13} />
    </span>
  );
}

/** Kind chip for uploaded media (image / video / file). */
function UploadBadge({ kind }: { kind: "image" | "video" | "file" }) {
  const Icon = kind === "video" ? Film : kind === "file" ? FileGlyph : ImageIcon;
  return (
    <span className="pointer-events-none absolute left-2 top-2 inline-flex size-6 items-center justify-center rounded-md bg-surface/90 text-muted-strong shadow-sm ring-1 ring-black/5 backdrop-blur-sm dark:ring-white/10">
      <Icon size={13} />
    </span>
  );
}

export function PlayBadge({ size = "md" }: { size?: "md" | "lg" }) {
  const box = size === "lg" ? "size-14" : "size-10";
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <span
        className={`${box} flex items-center justify-center rounded-full bg-black/55 text-white shadow-lg ring-1 ring-white/20 backdrop-blur-sm transition-transform duration-150 group-hover:scale-105`}
      >
        <Play size={size === "lg" ? 22 : 16} className="translate-x-px fill-current" />
      </span>
    </span>
  );
}

/** Subtle moving sheen while the link preview is being fetched. */
export function Shimmer() {
  return <span aria-hidden className="ref-shimmer pointer-events-none absolute inset-0" />;
}

/**
 * Provider-tinted stand-in when there is no thumbnail (or it failed to load): big glyph and
 * host. Designed to look intentional, not broken.
 */
export function ProviderPlaceholder({
  provider,
  host,
  className = "",
  glyphSize = 40,
}: {
  provider: Provider;
  host: string | null;
  className?: string;
  glyphSize?: number;
}) {
  return (
    <div
      className={`relative flex flex-col items-center justify-center gap-2.5 overflow-hidden ${className}`}
      style={{
        background: `radial-gradient(120% 90% at 50% 0%, ${providerTint(provider, 18)}, ${providerTint(provider, 7)})`,
      }}
    >
      <PlatformIcon platform={provider} size={glyphSize} className="text-foreground/80" />
      {host && (
        <span className="max-w-[85%] truncate text-[12px] font-medium text-muted-strong">
          {host}
        </span>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- card media

/** Extension of a filename in caps ("PDF"), or null. */
function extensionLabel(name: string | null | undefined): string | null {
  return /\.([a-z0-9]{1,6})$/i.exec(name ?? "")?.[1]?.toUpperCase() ?? null;
}

/**
 * Media area at the top of a reference card. Never interactive itself (the card is the button).
 * The card is a size container: media is capped at 1.2× the card width (`120cqw`) so a tall
 * image can't dominate the grid; the full image is in the detail view.
 */
export function CardMedia({ item, display }: { item: ReferenceItem; display: ReferenceDisplay }) {
  const [thumbFailed, setThumbFailed] = useState(false);
  const pending = item.unfurlStatus === "pending";

  if (item.kind === "file") {
    const ext = extensionLabel(item.media?.name);
    return (
      <div className="relative flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 bg-surface-hover">
        <FileTypeIcon
          contentType={item.media?.contentType ?? item.mimeType}
          name={item.media?.name}
          size={36}
          className="text-muted-strong"
        />
        <span className="text-[11px] font-semibold tracking-wide text-muted">
          {[ext, typeof item.media?.size === "number" ? formatBytes(item.media.size) : null]
            .filter(Boolean)
            .join(" · ") || "File"}
        </span>
        <UploadBadge kind="file" />
      </div>
    );
  }

  if (item.kind === "image" && item.mediaUrl) {
    return (
      <div className="relative bg-surface-hover">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.media?.previewUrl ?? item.mediaUrl}
          alt={display.title}
          loading="lazy"
          draggable={false}
          className="block max-h-[120cqw] min-h-16 w-full object-cover object-[center_30%]"
        />
        <UploadBadge kind="image" />
      </div>
    );
  }

  if (item.kind === "video" && item.mediaUrl) {
    return (
      <div className="relative bg-black">
        <video
          src={`${item.mediaUrl}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          className="pointer-events-none block max-h-[120cqw] min-h-24 w-full object-cover"
        />
        <UploadBadge kind="video" />
        <PlayBadge />
      </div>
    );
  }

  if (item.kind === "link" && item.thumbUrl && !thumbFailed) {
    const tall = display.parsed?.aspect === "vertical";
    return (
      <div className="relative bg-surface-hover">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.thumbUrl}
          alt=""
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setThumbFailed(true)}
          className={`block min-h-16 w-full object-cover object-[center_30%] ${tall ? "max-h-[120cqw]" : "max-h-[75cqw]"}`}
        />
        <ProviderBadge provider={display.provider} />
        {isVideoLink(display) && <PlayBadge />}
        {pending && <Shimmer />}
      </div>
    );
  }

  // Link without a usable thumbnail (or a file whose URL is gone).
  const provider = item.kind === "link" ? display.provider : "web";
  return (
    <div className="relative">
      <ProviderPlaceholder
        provider={provider}
        host={item.kind === "link" ? display.host : null}
        className="aspect-[16/10] w-full"
      />
      {item.kind === "link" && provider !== "web" && <ProviderBadge provider={provider} />}
      {pending && <Shimmer />}
    </div>
  );
}

// ---------------------------------------------------------------- detail media

function EmbedFrame({
  src,
  aspect,
  title,
  provider,
}: {
  src: string;
  aspect: "video" | "vertical" | "post";
  title: string;
  provider: Provider;
}) {
  const size =
    aspect === "video"
      ? "aspect-video w-full max-w-[960px]"
      : aspect === "vertical"
        ? "aspect-[9/16] h-[min(72dvh,680px)] max-w-full"
        : "h-[560px] w-full max-w-[560px] md:h-auto md:min-h-0 md:max-h-[820px] md:flex-1";
  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-border bg-surface shadow-sm ${size}`}
    >
      {/* Shown until (and in case) the embed paints over it. */}
      <div className="absolute inset-0">
        <ProviderPlaceholder
          provider={provider}
          host="Loading embed…"
          className="size-full"
          glyphSize={32}
        />
      </div>
      <iframe
        src={src}
        title={title}
        loading="lazy"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="absolute inset-0 block size-full border-0"
      />
    </div>
  );
}

/** Large media for the detail modal: embed, video player, zoomable image or a link preview. */
export function DetailMedia({
  item,
  display,
  onOpenImage,
}: {
  item: ReferenceItem;
  display: ReferenceDisplay;
  onOpenImage: (url: string) => void;
}) {
  const [thumbFailed, setThumbFailed] = useState(false);

  if (item.kind === "file") {
    const media = item.media;
    return (
      <div className="flex w-full max-w-[420px] flex-col items-center gap-4 rounded-xl border border-border bg-surface px-6 py-10 text-center shadow-sm">
        <span className="flex size-16 items-center justify-center rounded-2xl bg-surface-hover">
          <FileTypeIcon
            contentType={media?.contentType ?? item.mimeType}
            name={media?.name}
            size={32}
          />
        </span>
        <div className="min-w-0 max-w-full space-y-1">
          <div className="break-words text-[14px] font-medium text-foreground">
            {media?.name || display.title}
          </div>
          <div className="text-[12px] text-muted">
            {[
              extensionLabel(media?.name),
              typeof media?.size === "number" ? formatBytes(media.size) : null,
              media?.contentType,
            ]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        {media?.url ? (
          <DownloadButton
            fileId={media.id}
            url={media.url}
            label="Download"
            showLabel
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-60"
          />
        ) : (
          <span className="text-[12px] text-muted">This file is no longer available</span>
        )}
      </div>
    );
  }

  if (item.kind === "image" && item.mediaUrl) {
    const url = item.mediaUrl;
    return (
      <button
        type="button"
        onClick={() => onOpenImage(url)}
        className="flex max-w-full cursor-zoom-in items-center justify-center md:size-full"
        aria-label="View full size"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.media?.previewUrl ?? url}
          alt={display.title}
          className="max-h-[60dvh] max-w-full rounded-lg object-contain shadow-sm md:max-h-full"
        />
      </button>
    );
  }

  if (item.kind === "video" && item.mediaUrl) {
    return (
      <div className="flex max-w-full items-center justify-center md:size-full">
        <video
          src={item.mediaUrl}
          controls
          playsInline
          preload="metadata"
          className="max-h-[60dvh] max-w-full rounded-lg bg-black shadow-sm md:max-h-full"
        />
      </div>
    );
  }

  if (item.kind !== "link" || !item.url) {
    return (
      <ProviderPlaceholder
        provider="web"
        host="This file is no longer available"
        className="aspect-video w-full max-w-[640px] rounded-xl"
      />
    );
  }

  const parsed = display.parsed;
  if (parsed?.embedUrl && parsed.aspect) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2">
        <EmbedFrame
          src={parsed.embedUrl}
          aspect={parsed.aspect}
          title={display.title}
          provider={display.provider}
        />
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 text-[12px] text-muted transition-colors hover:text-foreground"
        >
          Embed not loading? Open on {PROVIDER_LABEL[display.provider]}
          <ExternalLink size={11} />
        </a>
      </div>
    );
  }

  // No embed: a large link-preview card that opens the original.
  const showThumb = item.thumbUrl && !thumbFailed;
  return (
    <a
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block w-full max-w-[640px] overflow-hidden rounded-xl border border-border bg-surface shadow-sm transition-colors hover:border-border-strong"
    >
      <div className="relative">
        {showThumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.thumbUrl ?? undefined}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
            className="block max-h-[52dvh] w-full bg-surface-hover object-cover"
          />
        ) : (
          <ProviderPlaceholder
            provider={display.provider}
            host={display.host}
            className="aspect-[16/9] w-full"
            glyphSize={56}
          />
        )}
        {showThumb && isVideoLink(display) && <PlayBadge size="lg" />}
        {item.unfurlStatus === "pending" && <Shimmer />}
      </div>
      <div className="space-y-1 border-t border-border px-4 py-3">
        <div className="flex items-center gap-1.5 text-[12px] text-muted">
          <PlatformIcon platform={display.provider} size={12} />
          <span className="truncate">{item.siteName || display.host}</span>
          <ExternalLink
            size={11}
            className="ml-auto shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          />
        </div>
        <div className="line-clamp-2 text-[14px] font-medium leading-snug text-foreground">
          {display.title}
        </div>
        {item.description && (
          <p className="line-clamp-3 text-[12px] leading-relaxed text-muted-strong">
            {item.description}
          </p>
        )}
      </div>
    </a>
  );
}
