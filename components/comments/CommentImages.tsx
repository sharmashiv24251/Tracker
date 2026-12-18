"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { ImageLightbox, LightboxImage } from "@/components/ImageLightbox";

type Attachment = { id: string; url: string | null };

/**
 * A comment's images: one image shows larger at its natural aspect; several form a tidy
 * grid of square tiles. Clicking any opens the lightbox with all of the comment's images.
 */
export function CommentImages({
  images,
  className = "",
}: {
  images: Attachment[];
  className?: string;
}) {
  const [viewerId, setViewerId] = useState<string | null>(null);
  const viewable: LightboxImage[] = images.flatMap((img) =>
    img.url ? [{ id: img.id, url: img.url }] : [],
  );
  const viewerIndex = viewerId ? viewable.findIndex((i) => i.id === viewerId) : -1;
  const single = images.length === 1;
  const cols = images.length === 2 || images.length === 4 ? 2 : 3;

  return (
    <>
      <div
        className={
          single
            ? `max-w-[260px] ${className}`
            : `grid gap-1.5 ${cols === 2 ? "max-w-[220px] grid-cols-2" : "max-w-[300px] grid-cols-3"} ${className}`
        }
      >
        {images.map((img, i) =>
          img.url ? (
            <button
              key={`${img.id}-${i}`}
              type="button"
              onClick={() => setViewerId(img.id)}
              aria-label={`Open image ${i + 1} of ${images.length}`}
              className={`block overflow-hidden rounded-lg border border-border bg-surface-hover transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                single ? "max-w-full" : "aspect-square w-full"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt=""
                loading="lazy"
                draggable={false}
                className={single ? "block max-h-[320px] w-auto max-w-full" : "size-full object-cover"}
              />
            </button>
          ) : (
            <div
              key={`${img.id}-${i}`}
              title="Image unavailable"
              className={`flex items-center justify-center rounded-lg border border-border bg-surface-hover text-muted ${
                single ? "h-24 w-32" : "aspect-square w-full"
              }`}
            >
              <ImageOff size={16} />
            </div>
          ),
        )}
      </div>
      <ImageLightbox
        images={viewable}
        index={viewerIndex >= 0 ? viewerIndex : null}
        onIndexChange={(i) => setViewerId(viewable[i]?.id ?? null)}
        onClose={() => setViewerId(null)}
      />
    </>
  );
}
