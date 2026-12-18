// Pure link parsing shared by the frontend and Convex (imported relatively from
// convex/). No DOM APIs, no `@/` imports.

export type Provider =
  | "youtube"
  | "instagram"
  | "x"
  | "reddit"
  | "linkedin"
  | "tiktok"
  | "web";

export const PROVIDER_LABEL: Record<Provider, string> = {
  youtube: "YouTube",
  instagram: "Instagram",
  x: "X",
  reddit: "Reddit",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  web: "Web",
};

export type ParsedLink = {
  /** Normalised absolute http(s) URL. */
  url: string;
  provider: Provider;
  /** Hostname without "www.". */
  host: string;
  /** Video id / tweet id / shortcode… */
  id: string | null;
  /** iframe src when the provider can be embedded. */
  embedUrl: string | null;
  /** 16:9 · 9:16 · tall scrolling post. */
  aspect: "video" | "vertical" | "post" | null;
};

const TRACKING_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "igshid",
  "igsh",
  "mc_cid",
  "mc_eid",
];

function toUrl(input: string): URL | null {
  let text = input.trim();
  if (!text || /\s/.test(text)) return null;
  // Strip wrapping <…> or trailing punctuation often copied with a link.
  text = text.replace(/^<(.+)>$/, "$1").replace(/[),.;!?]+$/, "");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    // Bare domains like "youtube.com/watch?v=…" or "www.x.com/…".
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}(:\d+)?([/?#].*)?$/i.test(text)) return null;
    text = `https://${text}`;
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname || !url.hostname.includes(".")) {
    if (url.hostname !== "localhost") return null;
  }
  return url;
}

function bareHost(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function segments(url: URL): string[] {
  return url.pathname.split("/").filter(Boolean);
}

const YT_ID = /^[A-Za-z0-9_-]{6,20}$/;

function parseYouTube(url: URL, host: string): Omit<ParsedLink, "url" | "host"> | null {
  let id: string | null = null;
  let vertical = false;
  const seg = segments(url);
  if (host === "youtu.be") {
    id = seg[0] ?? null;
  } else if (hostIs(host, "youtube.com") || hostIs(host, "youtube-nocookie.com")) {
    if (seg[0] === "watch") id = url.searchParams.get("v");
    else if (seg.length === 0 && url.searchParams.get("v")) id = url.searchParams.get("v");
    else if (seg[0] === "shorts") {
      id = seg[1] ?? null;
      vertical = true;
    } else if (seg[0] === "live" || seg[0] === "embed" || seg[0] === "v") id = seg[1] ?? null;
  } else {
    return null;
  }
  if (id && !YT_ID.test(id)) id = null;
  return {
    provider: "youtube",
    id,
    embedUrl: id ? `https://www.youtube-nocookie.com/embed/${id}` : null,
    aspect: id ? (vertical ? "vertical" : "video") : null,
  };
}

function parseX(url: URL): Omit<ParsedLink, "url" | "host"> {
  const seg = segments(url);
  let id: string | null = null;
  // /user/status/ID, /i/web/status/ID, /i/status/ID
  const statusIdx = seg.findIndex((s) => s === "status" || s === "statuses");
  if (statusIdx >= 0 && seg[statusIdx + 1] && /^\d+$/.test(seg[statusIdx + 1])) {
    id = seg[statusIdx + 1];
  }
  return {
    provider: "x",
    id,
    embedUrl: id ? `https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true` : null,
    aspect: id ? "post" : null,
  };
}

function parseInstagram(url: URL): Omit<ParsedLink, "url" | "host"> {
  const seg = segments(url);
  let id: string | null = null;
  let kind: "p" | "reel" | null = null;
  // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, optionally prefixed by /username/
  for (let i = 0; i < seg.length - 1; i++) {
    const s = seg[i];
    if (s === "p" || s === "reel" || s === "reels" || s === "tv") {
      if (/^[A-Za-z0-9_-]+$/.test(seg[i + 1])) {
        id = seg[i + 1];
        kind = s === "p" || s === "tv" ? "p" : "reel";
      }
      break;
    }
  }
  return {
    provider: "instagram",
    id,
    embedUrl: id && kind ? `https://www.instagram.com/${kind}/${id}/embed/` : null,
    aspect: id ? (kind === "reel" ? "vertical" : "post") : null,
  };
}

function parseReddit(url: URL, host: string): Omit<ParsedLink, "url" | "host"> {
  const seg = segments(url);
  let id: string | null = null;
  let embedUrl: string | null = null;
  if (host === "redd.it") {
    id = seg[0] ?? null;
  } else if (seg[0] === "r" && seg[2] === "comments" && seg[1] && seg[3]) {
    id = seg[3];
    const slug = seg[4] ?? "_";
    embedUrl = `https://embed.reddit.com/r/${seg[1]}/comments/${id}/${slug}/?embed=true`;
  } else if (seg[0] === "comments" && seg[1]) {
    id = seg[1];
  }
  return { provider: "reddit", id, embedUrl, aspect: id ? "post" : null };
}

function parseTikTok(url: URL): Omit<ParsedLink, "url" | "host"> {
  const seg = segments(url);
  let id: string | null = null;
  const videoIdx = seg.indexOf("video");
  if (videoIdx >= 0 && seg[videoIdx + 1] && /^\d+$/.test(seg[videoIdx + 1])) {
    id = seg[videoIdx + 1];
  }
  return {
    provider: "tiktok",
    id,
    embedUrl: id ? `https://www.tiktok.com/embed/v2/${id}` : null,
    aspect: id ? "vertical" : null,
  };
}

function parseLinkedIn(url: URL): Omit<ParsedLink, "url" | "host"> {
  const path = decodeURIComponent(url.pathname);
  let urn: string | null = null;
  const feed = path.match(/urn:li:(activity|share|ugcPost):(\d+)/);
  if (feed) {
    urn = `urn:li:${feed[1]}:${feed[2]}`;
  } else {
    const activity = path.match(/-activity-(\d+)-/) ?? path.match(/activity-(\d{10,})/);
    if (activity) urn = `urn:li:activity:${activity[1]}`;
    else {
      const ugc = path.match(/-ugcPost-(\d+)-/);
      if (ugc) urn = `urn:li:ugcPost:${ugc[1]}`;
    }
  }
  return {
    provider: "linkedin",
    id: urn ? urn.split(":").pop() ?? null : null,
    embedUrl: urn ? `https://www.linkedin.com/embed/feed/update/${urn}` : null,
    aspect: urn ? "post" : null,
  };
}

/** Parses and normalises an http(s) link. Returns null when it is not a valid URL. */
export function parseLink(input: string): ParsedLink | null {
  const url = toUrl(input);
  if (!url) return null;
  url.hash = url.hash === "#" ? "" : url.hash;
  for (const p of TRACKING_PARAMS) url.searchParams.delete(p);
  const host = bareHost(url);

  let parsed: Omit<ParsedLink, "url" | "host"> | null = null;
  if (host === "youtu.be" || hostIs(host, "youtube.com") || hostIs(host, "youtube-nocookie.com")) {
    parsed = parseYouTube(url, host);
  } else if (
    hostIs(host, "x.com") ||
    hostIs(host, "twitter.com") ||
    host === "fxtwitter.com" ||
    host === "vxtwitter.com"
  ) {
    parsed = parseX(url);
  } else if (hostIs(host, "instagram.com") || host === "instagr.am") {
    parsed = parseInstagram(url);
  } else if (hostIs(host, "reddit.com") || host === "redd.it") {
    parsed = parseReddit(url, host);
  } else if (hostIs(host, "tiktok.com")) {
    parsed = parseTikTok(url);
  } else if (hostIs(host, "linkedin.com") || host === "lnkd.in") {
    parsed = parseLinkedIn(url);
  }

  return {
    url: url.toString(),
    host,
    ...(parsed ?? { provider: "web", id: null, embedUrl: null, aspect: null }),
  };
}

/** True when the whole (trimmed) text is a single http(s) link. */
export function looksLikeUrl(text: string): boolean {
  const t = text.trim();
  if (!t || /\s/.test(t)) return false;
  if (/^https?:\/\//i.test(t)) return parseLink(t) !== null;
  // Bare domains need a path or a well-known host to avoid matching "e.g." / "file.txt".
  if (/^([a-z0-9-]+\.)+[a-z]{2,}\/\S*$/i.test(t) || /^www\./i.test(t)) {
    return parseLink(t) !== null;
  }
  return false;
}
