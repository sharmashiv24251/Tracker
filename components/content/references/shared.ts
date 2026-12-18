import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { ParsedLink, Provider, PROVIDER_LABEL, parseLink } from "@/lib/links";
import { PLATFORM_COLOR } from "@/components/ui/PlatformIcon";

export type ReferenceItem = FunctionReturnType<typeof api.references.list>[number];

const PROVIDERS = new Set<string>(Object.keys(PROVIDER_LABEL));

export function asProvider(value: string | undefined | null): Provider {
  return value && PROVIDERS.has(value) ? (value as Provider) : "web";
}

/** Everything the card / detail need to present a reference, derived once. */
export type ReferenceDisplay = {
  provider: Provider;
  parsed: ParsedLink | null;
  host: string | null;
  /** User / unfurled title, else a readable guess from the URL, else the host. */
  title: string;
  /** True when `title` is our own fallback (not set by a person or the unfurl). */
  titleIsFallback: boolean;
  /** Author or site, whichever is more specific. */
  byline: string | null;
};

function humanize(slug: string): string {
  const text = slug
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Best-effort readable title from a URL path, e.g. "/r/x/comments/abc/my_great_post" → "My great post". */
export function readablePath(parsed: ParsedLink): string | null {
  let url: URL;
  try {
    url = new URL(parsed.url);
  } catch {
    return null;
  }
  let segs: string[];
  try {
    segs = decodeURIComponent(url.pathname).split("/").filter(Boolean);
  } catch {
    segs = url.pathname.split("/").filter(Boolean);
  }
  if (parsed.provider === "linkedin") {
    // /posts/jane-doe_some-title-activity-7123-abcd → "Some title"
    const post = segs.find((s) => /-activity-\d+/.test(s) || /-ugcPost-\d+/.test(s));
    if (post) {
      const body = post.replace(/-(activity|ugcPost)-\d+.*$/, "").replace(/^[^_]+_/, "");
      const h = humanize(body);
      if (h) return h;
    }
  }
  if (parsed.provider === "reddit" && segs[0] === "r" && segs[2] === "comments" && segs[4]) {
    return humanize(segs[4]);
  }
  if (parsed.provider === "youtube") {
    if (parsed.aspect === "vertical") return "YouTube Short";
    if (parsed.id) return "YouTube video";
    if (segs[0]?.startsWith("@")) return segs[0];
  }
  if (parsed.provider === "x" && segs[0] && segs[0] !== "i") {
    return segs.includes("status") ? `Post by @${segs[0]}` : `@${segs[0]}`;
  }
  if (parsed.provider === "instagram" && segs[0]) {
    if (segs[0] === "reel" || segs[0] === "reels") return "Instagram reel";
    if (segs[0] === "p" || segs[0] === "tv") return "Instagram post";
    return `@${segs[0]}`;
  }
  if (parsed.provider === "tiktok" && segs[0]?.startsWith("@")) {
    return segs.includes("video") ? `Video by ${segs[0]}` : segs[0];
  }
  // A slug-like segment ("how-we-grew-to-10k") reads best; prefer the last one.
  const slug = [...segs]
    .reverse()
    .find((s) => /[a-z]/i.test(s) && /[-_]/.test(s) && s.length > 3);
  if (slug) return humanize(slug);
  if (segs.length === 0) return null;
  const path = `/${segs.join("/")}`;
  return `${parsed.host}${path.length > 48 ? `${path.slice(0, 47)}…` : path}`;
}

export function describeReference(ref: ReferenceItem): ReferenceDisplay {
  const parsed = ref.kind === "link" && ref.url ? parseLink(ref.url) : null;
  const provider = ref.kind === "link" ? asProvider(ref.provider ?? parsed?.provider) : "web";
  const host = parsed?.host ?? null;
  const userTitle = ref.title?.trim();
  let title: string;
  let titleIsFallback = false;
  if (userTitle) {
    title = userTitle;
  } else {
    titleIsFallback = true;
    if (parsed) title = readablePath(parsed) ?? parsed.host;
    else if (ref.kind === "video") title = "Video";
    else if (ref.kind === "image") title = "Image";
    else if (ref.kind === "file") {
      // An uploaded file reads best under its own name.
      const name = ref.media?.name?.trim();
      title = name || "File";
      titleIsFallback = !name;
    }
    else title = ref.url ?? "Reference";
  }
  const byline =
    ref.authorName?.trim() || ref.siteName?.trim() || (ref.kind === "link" ? host : null);
  return { provider, parsed, host, title, titleIsFallback, byline };
}

/** Soft brand-tinted background for placeholders; neutral for monochrome brands. */
export function providerTint(provider: Provider, strength = 12): string {
  const color = PLATFORM_COLOR[provider];
  if (!color) return "var(--surface-hover)";
  return `color-mix(in srgb, ${color} ${strength}%, var(--surface))`;
}

/** Whether a provider's media is a video (gets a play badge on its thumbnail). */
export function isVideoLink(display: ReferenceDisplay): boolean {
  if (display.provider === "youtube" || display.provider === "tiktok") return true;
  return display.provider === "instagram" && display.parsed?.aspect === "vertical";
}
