"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

/** Copies `text` and says "Copied" for a moment. */
export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied",
  className = "",
  iconOnly = false,
  labelClassName = "",
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  iconOnly?: boolean;
  /** e.g. "hidden sm:inline" to show only the icon on phones. */
  labelClassName?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers / insecure origins: fall back to a hidden textarea.
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void copy();
      }}
      title={iconOnly ? (copied ? copiedLabel : label) : undefined}
      aria-label={iconOnly || labelClassName ? label : undefined}
      className={`inline-flex items-center gap-1.5 transition-colors ${
        copied ? "text-status-done" : ""
      } ${className}`}
    >
      <Icon size={13} />
      {!iconOnly && <span aria-live="polite" className={labelClassName}>{copied ? copiedLabel : label}</span>}
    </button>
  );
}
