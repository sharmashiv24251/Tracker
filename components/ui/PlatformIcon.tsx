"use client";

import { useId } from "react";
import { Globe } from "lucide-react";
import type { Provider } from "@/lib/links";

/**
 * Inline brand glyphs for the platforms we save references from / plan content for.
 * lucide-react no longer ships brand icons, so these are drawn here (24×24 viewBox).
 * Multi-part marks use an SVG mask so they work on any background in light and dark mode.
 */

/** Brand tint per platform. `null` = follows the text colour (X, TikTok, web are black/white). */
export const PLATFORM_COLOR: Record<Provider, string | null> = {
  linkedin: "#0a66c2",
  x: null,
  reddit: "#ff4500",
  instagram: "#e4405f",
  youtube: "#ff0000",
  tiktok: null,
  web: null,
};

const KNOWN: Provider[] = ["linkedin", "x", "reddit", "instagram", "youtube", "tiktok", "web"];

function asProvider(platform: string): Provider {
  const p = platform.trim().toLowerCase();
  if (p === "twitter") return "x";
  return (KNOWN as string[]).includes(p) ? (p as Provider) : (platformFromName(p) ?? "web");
}

/** Guess a platform from a free-form name, e.g. "LinkedIn content" → "linkedin". */
export function platformFromName(name: string): Provider | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  if (n.includes("linkedin")) return "linkedin";
  if (n.includes("reddit")) return "reddit";
  if (n.includes("instagram") || /\b(insta|ig|reels?)\b/.test(n)) return "instagram";
  if (n.includes("youtube") || /\b(yt|shorts)\b/.test(n)) return "youtube";
  if (n.includes("tiktok") || n.includes("tik tok")) return "tiktok";
  if (n.includes("twitter") || /(^|[^a-z])x([^a-z]|$)/.test(n)) return "x";
  return null;
}

export function PlatformIcon({
  platform,
  size = 14,
  className = "",
  colored = true,
}: {
  platform: Provider | string;
  size?: number;
  className?: string;
  /** Brand colours (default) or monochrome `currentColor`. */
  colored?: boolean;
}) {
  const provider = asProvider(platform);
  const rawId = useId();
  const maskId = `pi${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  if (provider === "web") {
    return <Globe size={size} className={`shrink-0 ${className}`} aria-hidden />;
  }

  const fill = (colored && PLATFORM_COLOR[provider]) || "currentColor";

  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    "aria-hidden": true,
    className: `shrink-0 ${className}`,
  } as const;

  switch (provider) {
    case "linkedin":
      return (
        <svg {...common}>
          <path
            fill={fill}
            d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"
          />
        </svg>
      );
    case "x":
      return (
        <svg {...common}>
          <path
            fill={fill}
            d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"
          />
        </svg>
      );
    case "tiktok":
      return (
        <svg {...common}>
          <path
            fill={fill}
            d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"
          />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common}>
          <mask id={maskId}>
            <rect width="24" height="24" fill="#fff" />
            <path d="M9.75 8.25v7.5L16.25 12z" fill="#000" />
          </mask>
          <rect x="0.5" y="3.75" width="23" height="16.5" rx="4.5" fill={fill} mask={`url(#${maskId})`} />
        </svg>
      );
    case "instagram":
      return (
        <svg {...common}>
          <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="5.25" fill="none" stroke={fill} strokeWidth="2.2" />
          <circle cx="12" cy="12" r="4.25" fill="none" stroke={fill} strokeWidth="2.2" />
          <circle cx="17.4" cy="6.6" r="1.35" fill={fill} />
        </svg>
      );
    case "reddit":
      return (
        <svg {...common}>
          <mask id={maskId}>
            <rect width="24" height="24" fill="#fff" />
            {/* face, ears and antenna knocked out of the disc */}
            <ellipse cx="12" cy="14.2" rx="6.6" ry="4.4" fill="#000" />
            <circle cx="5.9" cy="11.4" r="1.7" fill="#000" />
            <circle cx="18.1" cy="11.4" r="1.7" fill="#000" />
            <circle cx="16.4" cy="5.6" r="1.4" fill="#000" />
            <path d="M12 10 12.9 5.2 16.4 5.6" fill="none" stroke="#000" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
            {/* eyes and smile stay filled */}
            <circle cx="9.5" cy="13.6" r="1.15" fill="#fff" />
            <circle cx="14.5" cy="13.6" r="1.15" fill="#fff" />
            <path d="M9.4 16.3c1.6 1.1 3.6 1.1 5.2 0" fill="none" stroke="#fff" strokeWidth="1" strokeLinecap="round" />
          </mask>
          <circle cx="12" cy="12" r="12" fill={fill} mask={`url(#${maskId})`} />
        </svg>
      );
  }
}
