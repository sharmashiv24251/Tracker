"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";

export type LightboxImage = { id: string; url: string };

const SWIPE_THRESHOLD = 50;

/**
 * Full-screen image viewer. Rendered in a portal on document.body so it escapes
 * the task modal's transformed / overflow-hidden container, and stacked above
 * Modal (z 50) and ConfirmDialog (z 70).
 *
 * Keyboard handling uses a window *capture* listener and stops propagation, so
 * Esc / arrow keys never reach the bubble-phase window listener that Modal uses
 * to close itself. Esc therefore closes only the lightbox.
 */
export function ImageLightbox({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: LightboxImage[];
  /** Index of the image to show, or null when closed. */
  index: number | null;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const open = index !== null && index >= 0 && index < images.length;
  const count = images.length;
  const hasMany = count > 1;
  const touchStartX = useRef<number | null>(null);

  const go = (delta: number) => {
    if (!open || !hasMany) return;
    onIndexChange((index + delta + count) % count);
  };

  // Keep the latest handlers in a ref so the key listener is attached once per open.
  const handlersRef = useRef({ go, onClose });
  useEffect(() => {
    handlersRef.current = { go, onClose };
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handlersRef.current.onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handlersRef.current.go(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        handlersRef.current.go(1);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);

    // Return focus to whatever opened the viewer (the thumbnail) on close.
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const image = images[index];
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={hasMany ? `Image ${index + 1} of ${count}` : "Image viewer"}
      className="animate-overlay-in fixed inset-0 z-[80] flex flex-col bg-black/90 backdrop-blur-sm select-none"
      onClick={onClose}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        const end = e.changedTouches[0]?.clientX;
        if (start === null || end === undefined) return;
        const dx = end - start;
        if (Math.abs(dx) > SWIPE_THRESHOLD) go(dx < 0 ? 1 : -1);
      }}
    >
      {/* Top bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-3 sm:px-5">
        <span className="min-w-[3rem] text-[13px] font-medium tabular-nums text-white/70">
          {hasMany ? `${index + 1} / ${count}` : ""}
        </span>
        <div className="flex items-center gap-1.5">
          <a
            href={image.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={stop}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Open original in new tab"
          >
            <ExternalLink size={15} />
            <span className="hidden sm:inline">Open original</span>
          </a>
          <button
            type="button"
            autoFocus
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            aria-label="Close image viewer"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Image stage: clicks on empty space fall through to the backdrop and close. */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-20">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={image.url}
          src={image.url}
          alt={hasMany ? `Attachment ${index + 1} of ${count}` : "Attachment"}
          onClick={stop}
          draggable={false}
          className="animate-modal-in max-h-[calc(100dvh-7rem)] max-w-full rounded-lg object-contain shadow-2xl"
        />

        {hasMany && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                go(-1);
              }}
              className="absolute left-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white/90 ring-1 ring-white/10 transition-colors hover:bg-white/20 hover:text-white active:scale-95 sm:left-5"
              aria-label="Previous image"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                go(1);
              }}
              className="absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white/90 ring-1 ring-white/10 transition-colors hover:bg-white/20 hover:text-white active:scale-95 sm:right-5"
              aria-label="Next image"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
