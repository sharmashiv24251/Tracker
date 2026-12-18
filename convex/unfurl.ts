// Link preview ("unfurl") pipeline for link references. Default Convex runtime, `fetch` only.
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { ParsedLink, parseLink } from "../lib/links";
import { deleteFiles } from "./fileRefs";
import { deleteObject, newObjectKey, normalizeMediaType, parseObjectKey, putObject } from "./gcs";

const PAGE_TIMEOUT_MS = 8000;
const OEMBED_TIMEOUT_MS = 6000;
const IMAGE_TIMEOUT_MS = 10000;
const MAX_PAGE_BYTES = 512 * 1024;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
// Many social sites only serve Open Graph tags to link-preview crawlers.
const PREVIEW_BOT_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

type Meta = {
  title?: string;
  description?: string;
  siteName?: string;
  authorName?: string;
  thumbnailUrl?: string;
};

// ---------------------------------------------------------------- internal db access

export const getForUnfurl = internalQuery({
  args: { id: v.id("references") },
  handler: async (ctx, args) => {
    const ref = await ctx.db.get("references", args.id);
    if (!ref || ref.kind !== "link" || !ref.url) return null;
    return { url: ref.url };
  },
});

export const apply = internalMutation({
  args: {
    id: v.id("references"),
    ok: v.boolean(),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    siteName: v.optional(v.string()),
    authorName: v.optional(v.string()),
    thumbnailUrl: v.optional(v.string()),
    // A thumbnail the action already stored in the bucket (area "unfurl").
    thumbnail: v.optional(
      v.object({ key: v.string(), contentType: v.string(), size: v.number() }),
    ),
  },
  handler: async (ctx, args) => {
    const thumb = args.thumbnail;
    if (thumb && parseObjectKey(thumb.key)?.area !== "unfurl") {
      throw new Error("Invalid thumbnail key");
    }
    const ref = await ctx.db.get("references", args.id);
    if (!ref || !args.ok) {
      // Reference deleted while we were fetching, or nothing usable: drop the thumbnail.
      if (thumb) {
        await ctx.scheduler.runAfter(0, internal.files.deleteObjects, { keys: [thumb.key] });
      }
    }
    if (!ref) return null;
    if (!args.ok) {
      await ctx.db.patch("references", args.id, { unfurlStatus: "failed" });
      return null;
    }
    const patch: Partial<{
      unfurlStatus: "done";
      title: string;
      description: string;
      siteName: string;
      authorName: string;
      thumbnailUrl: string;
      thumbnailStorageId: Id<"files">;
    }> = { unfurlStatus: "done" };
    // Never overwrite a title the user typed.
    if (!ref.title && args.title) patch.title = args.title;
    if (args.description) patch.description = args.description;
    if (args.siteName) patch.siteName = args.siteName;
    if (args.authorName) patch.authorName = args.authorName;
    if (args.thumbnailUrl) patch.thumbnailUrl = args.thumbnailUrl;
    if (thumb) {
      await deleteFiles(ctx, [ref.thumbnailStorageId]);
      patch.thumbnailStorageId = await ctx.db.insert("files", {
        key: thumb.key,
        contentType: thumb.contentType,
        size: thumb.size,
      });
    }
    await ctx.db.patch("references", args.id, patch);
    return null;
  },
});

// ---------------------------------------------------------------- network helpers

function isPublicHttpUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::1" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^f[cd][0-9a-f]{2}:/.test(host) ||
    /^fe80:/.test(host)
  ) {
    return false;
  }
  return true;
}

async function cancelBody(res: Response) {
  try {
    await res.body?.cancel();
  } catch {
    // ignore
  }
}

/**
 * Fetches `url` and hands the response to `handle`. The abort timer covers the whole
 * exchange — headers *and* body reading inside `handle` — so a server that stalls the body
 * is still cut off. Redirects that land on a non-public address are treated as failures
 * (the body is never read). Never throws.
 */
async function withResponse<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  handle: (res: Response) => Promise<T | null>,
): Promise<T | null> {
  if (!isPublicHttpUrl(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, redirect: "follow", signal: controller.signal });
    if (res.url && !isPublicHttpUrl(res.url)) {
      controller.abort();
      return null;
    }
    if (!res.ok) {
      await cancelBody(res);
      return null;
    }
    return await handle(res);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads at most `limit` bytes of a response body. Returns null when it is larger and `strict`. */
async function readLimited(
  res: Response,
  limit: number,
  strict: boolean,
): Promise<Uint8Array | null> {
  const declared = Number(res.headers.get("content-length") ?? "");
  if (strict && Number.isFinite(declared) && declared > limit) return null;
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > limit) return strict ? null : buf.slice(0, limit);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > limit) {
        if (strict) return null;
        chunks.push(value.slice(0, limit - total));
        total = limit;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  return await withResponse(
    url,
    { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
    OEMBED_TIMEOUT_MS,
    async (res) => {
      const bytes = await readLimited(res, MAX_PAGE_BYTES, true);
      if (!bytes) return null;
      const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
      return data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : null;
    },
  );
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

// ---------------------------------------------------------------- HTML parsing

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
  deg: "°",
  euro: "€",
  pound: "£",
  times: "×",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return match;
      try {
        return String.fromCodePoint(n);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

function clean(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const t = decodeEntities(value.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return undefined;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  for (const m of tag.matchAll(re)) {
    attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  }
  return attrs;
}

function resolveUrl(raw: string | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(decodeEntities(raw.trim()), base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

function parseHtmlMeta(html: string, pageUrl: string): Meta {
  const head = html.slice(0, MAX_PAGE_BYTES);
  const meta = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = parseAttributes(m[0]);
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop ?? "").toLowerCase();
    const content = attrs.content;
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content);
  }
  const titleTag = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  let imageLink: string | undefined;
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = parseAttributes(m[0]);
    if ((attrs.rel ?? "").toLowerCase() === "image_src" && attrs.href) {
      imageLink = attrs.href;
      break;
    }
  }
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const value = meta.get(k);
      if (value && value.trim()) return value;
    }
    return undefined;
  };
  return {
    title: clean(get("og:title", "twitter:title") ?? titleTag, 300),
    description: clean(get("og:description", "twitter:description", "description"), 1000),
    siteName: clean(get("og:site_name", "application-name"), 120),
    authorName: clean(get("author", "article:author", "twitter:creator"), 120),
    thumbnailUrl: resolveUrl(
      get("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src") ??
        imageLink,
      pageUrl,
    ),
  };
}

const GENERIC_TITLES = new Set([
  "instagram",
  "login • instagram",
  "instagram login",
  "reddit",
  "reddit - the heart of the internet",
  "reddit - dive into anything",
  "blocked",
  "x",
  "twitter",
  "linkedin",
  "linkedin login, sign in | linkedin",
  "sign up | linkedin",
  "tiktok",
  "tiktok - make your day",
  "log in",
  "login",
  "sign in",
  "just a moment...",
  "access denied",
  "attention required! | cloudflare",
  "403 forbidden",
  "404 not found",
  "page not found",
]);

function isGenericTitle(title: string | undefined): boolean {
  return title !== undefined && GENERIC_TITLES.has(title.trim().toLowerCase());
}

function charsetOf(contentType: string | null): string {
  const m = contentType?.match(/charset=["']?([\w-]+)/i);
  return m ? m[1].toLowerCase() : "utf-8";
}

async function fetchPageMeta(url: string, userAgent: string): Promise<Meta | null> {
  return await withResponse<Meta>(
    url,
    {
      headers: {
        "User-Agent": userAgent,
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    },
    PAGE_TIMEOUT_MS,
    async (res) => {
      const type = res.headers.get("content-type") ?? "";
      if (type && !/html|xml/i.test(type)) {
        await cancelBody(res);
        // Direct link to an image: use it as its own thumbnail.
        return /^image\//i.test(type) ? { thumbnailUrl: res.url || url } : null;
      }
      const bytes = await readLimited(res, MAX_PAGE_BYTES, false);
      if (!bytes) return null;
      let html: string;
      try {
        html = new TextDecoder(charsetOf(type)).decode(bytes);
      } catch {
        html = new TextDecoder().decode(bytes);
      }
      const meta = parseHtmlMeta(html, res.url || url);
      // Login walls / bot blocks / homepage shells: their meta describes the site, not the link.
      if (isGenericTitle(meta.title)) return null;
      return meta;
    },
  );
}

// ---------------------------------------------------------------- providers

async function oembedMeta(link: ParsedLink): Promise<Meta | null> {
  const u = encodeURIComponent(link.url);
  switch (link.provider) {
    case "youtube": {
      const data = await fetchJson(`https://www.youtube.com/oembed?url=${u}&format=json`);
      if (!data) return null;
      return {
        title: clean(str(data.title), 300),
        authorName: clean(str(data.author_name), 120),
        siteName: "YouTube",
        thumbnailUrl: str(data.thumbnail_url),
      };
    }
    case "tiktok": {
      const data = await fetchJson(`https://www.tiktok.com/oembed?url=${u}`);
      if (!data) return null;
      return {
        title: clean(str(data.title), 300),
        authorName: clean(str(data.author_name), 120),
        siteName: "TikTok",
        thumbnailUrl: str(data.thumbnail_url),
      };
    }
    case "x": {
      const data = await fetchJson(
        `https://publish.twitter.com/oembed?url=${u}&omit_script=1&dnt=true`,
      );
      if (!data) return null;
      const html = str(data.html) ?? "";
      const text = clean(
        html
          .match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1]
          ?.replace(/<br\s*\/?>/gi, " ")
          .replace(/<a[^>]*>\s*pic\.twitter\.com\/[^<]*<\/a>/gi, "")
          .replace(/pic\.twitter\.com\/\S+/gi, ""),
        1000,
      );
      const author = clean(str(data.author_name), 120);
      return {
        title: text ? clean(text, 300) : author ? `Post by ${author}` : undefined,
        description: text,
        authorName: author,
        siteName: "X",
      };
    }
    case "reddit": {
      const data = await fetchJson(`https://www.reddit.com/oembed?url=${u}`);
      if (!data) return null;
      return {
        title: clean(str(data.title), 300),
        authorName: clean(str(data.author_name), 120),
        siteName: "Reddit",
        thumbnailUrl: str(data.thumbnail_url),
      };
    }
    default:
      return null;
  }
}

function merge(base: Meta, extra: Meta | null): Meta {
  if (!extra) return base;
  return {
    title: base.title ?? extra.title,
    description: base.description ?? extra.description,
    siteName: base.siteName ?? extra.siteName,
    authorName: base.authorName ?? extra.authorName,
    thumbnailUrl: base.thumbnailUrl ?? extra.thumbnailUrl,
  };
}

function hasAnything(meta: Meta): boolean {
  return Boolean(meta.title || meta.description || meta.thumbnailUrl);
}

async function collectMeta(link: ParsedLink): Promise<Meta> {
  let meta: Meta = {};
  meta = merge(meta, await oembedMeta(link));
  if (!meta.title || !meta.thumbnailUrl) {
    const preferBot = link.provider !== "web" && link.provider !== "youtube";
    const first = await fetchPageMeta(link.url, preferBot ? PREVIEW_BOT_UA : BROWSER_UA);
    meta = merge(meta, first);
    if (!meta.title || !meta.thumbnailUrl) {
      meta = merge(meta, await fetchPageMeta(link.url, preferBot ? BROWSER_UA : PREVIEW_BOT_UA));
    }
  }
  if (link.provider === "youtube" && link.id && !meta.thumbnailUrl) {
    meta.thumbnailUrl = `https://i.ytimg.com/vi/${link.id}/hqdefault.jpg`;
  }
  return meta;
}

async function downloadImage(url: string, referer: string): Promise<Blob | null> {
  return await withResponse(
    url,
    {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
        Referer: referer,
      },
    },
    IMAGE_TIMEOUT_MS,
    async (res) => {
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!type.startsWith("image/")) {
        await cancelBody(res);
        return null;
      }
      const bytes = await readLimited(res, MAX_IMAGE_BYTES, true);
      if (!bytes || bytes.byteLength === 0) return null;
      return new Blob([new Uint8Array(bytes)], { type });
    },
  );
}

/** Copies a link thumbnail into the bucket; on failure the remote `thumbnailUrl` is used. */
async function storeThumbnail(
  blob: Blob,
): Promise<{ key: string; contentType: string; size: number } | undefined> {
  const contentType = normalizeMediaType(blob.type) ?? "image/jpeg";
  const key = newObjectKey("unfurl", contentType);
  try {
    await putObject(key, blob, contentType);
    return { key, contentType, size: blob.size };
  } catch (err) {
    console.warn("storing link thumbnail failed", err);
    return undefined;
  }
}

// ---------------------------------------------------------------- action

export const run = internalAction({
  args: { id: v.id("references") },
  handler: async (ctx, args) => {
    let ok = false;
    let meta: Meta = {};
    let thumbnail: { key: string; contentType: string; size: number } | undefined;
    let url: string | null = null;
    try {
      const ref = await ctx.runQuery(internal.unfurl.getForUnfurl, { id: args.id });
      if (!ref) return null;
      url = ref.url;
      const link = parseLink(ref.url);
      if (link) {
        meta = await collectMeta(link);
        if (meta.thumbnailUrl) {
          const blob = await downloadImage(meta.thumbnailUrl, link.url);
          if (blob) thumbnail = await storeThumbnail(blob);
        }
        ok = hasAnything(meta);
      }
    } catch (err) {
      console.warn("unfurl failed", url, err);
      ok = false;
    }

    // Always end in a terminal status ("done" or "failed"); a failed write is retried once
    // as a bare "failed" so the reference can never stay "pending".
    try {
      await ctx.runMutation(internal.unfurl.apply, {
        id: args.id,
        ok,
        title: meta.title,
        description: meta.description,
        siteName: meta.siteName,
        authorName: meta.authorName,
        thumbnailUrl: meta.thumbnailUrl,
        thumbnail,
      });
    } catch (err) {
      console.warn("unfurl apply failed", url, err);
      await ctx.runMutation(internal.unfurl.apply, { id: args.id, ok: false });
      if (thumbnail) {
        try {
          await deleteObject(thumbnail.key);
        } catch {
          // ignore
        }
      }
    }
    return null;
  },
});
