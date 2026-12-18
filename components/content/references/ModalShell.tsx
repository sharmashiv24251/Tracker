"use client";

import { ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

function isEditable(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
}

/** A dropdown / popover panel (Dropdown, shell Popover) is open: it handles its own Esc. */
function floatingPanelOpen(): boolean {
  return document.querySelector(".card-shadow-lg.fixed") !== null;
}

/**
 * Overlay + panel with the same look and animation as `components/ui/Modal`, rendered in a
 * portal so it stacks above the app chrome. Esc closes it unless something on top (a dropdown,
 * the image lightbox, a confirm dialog via `escDisabled`) handles Esc first. With
 * `escBlursFields`, Esc inside a text field only leaves the field; the next Esc closes.
 */
export function ModalShell({
  onClose,
  children,
  panelClassName,
  label,
  escDisabled = false,
  escBlursFields = false,
  z = 50,
}: {
  onClose: () => void;
  children: ReactNode;
  panelClassName: string;
  label: string;
  escDisabled?: boolean;
  escBlursFields?: boolean;
  z?: number;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, escDisabled, escBlursFields });
  useEffect(() => {
    latest.current = { onClose, escDisabled, escBlursFields };
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const { onClose, escDisabled, escBlursFields } = latest.current;
      if (escDisabled || floatingPanelOpen()) return;
      const active = document.activeElement;
      if (escBlursFields && isEditable(active) && panelRef.current?.contains(active)) {
        active.blur();
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={label}
      className="fixed inset-0 flex items-center justify-center p-2 sm:p-4"
      style={{ zIndex: z }}
    >
      <div
        className="animate-overlay-in absolute inset-0 bg-black/30 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        className={`animate-modal-in card-shadow-lg relative flex w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface-raised ${panelClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
