// Google Cloud Storage helpers: object keys, limits and V4 signed URLs.
// No Convex functions are registered here. Signing uses Web Crypto (RSASSA-PKCS1-v1_5 /
// SHA-256), which the default Convex runtime provides, so no "use node" is needed.

export const UPLOAD_AREAS = [
  "tasks",
  "comments",
  "references",
  "whiteboard",
  "drive",
  "recipes",
] as const;
export const FILE_AREAS = [...UPLOAD_AREAS, "unfurl"] as const;
export type UploadArea = (typeof UPLOAD_AREAS)[number];
export type FileArea = (typeof FILE_AREAS)[number];

export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
/** Videos and other (non-image) files. */
export const MAX_FILE_BYTES = 1024 * 1024 * 1024;
export const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;
/** Drive takes any file up to 5 GB, images included (no 50 MB image cap there). */
export const MAX_DRIVE_FILE_BYTES = 5 * 1024 * 1024 * 1024;

/**
 * Objects never change once written (every upload gets a fresh key), so browsers may keep
 * them for a year. `private` keeps Google's shared edge cache out: a deleted object must stop
 * being served right away, not linger in the CDN until max-age runs out.
 */
export const IMMUTABLE_CACHE_CONTROL = "private, max-age=31536000, immutable";

const NOT_CONFIGURED = "File storage is not configured";
const HOST = "storage.googleapis.com";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const KEY_RE = new RegExp(
  `^(${FILE_AREAS.join("|")})/(\\d{4})/(\\d{2})/(${UUID})\\.([a-z0-9]{1,8})$`,
);

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/pjpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/tiff": "tiff",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "video/3gpp": "3gp",
  "video/x-msvideo": "avi",
  "video/mpeg": "mpeg",
  "video/ogg": "ogv",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/json": "json",
};

export function extensionFor(contentType: string): string {
  const type = contentType.toLowerCase();
  if (EXTENSIONS[type]) return EXTENSIONS[type];
  const sub = (type.split("/")[1] ?? "").replace(/^x-/, "").replace(/[^a-z0-9]/g, "");
  return sub.length > 0 && sub.length <= 8 ? sub : "bin";
}

/** Lower-cased content type when it is an image or video type, else null. */
export function normalizeMediaType(contentType: string): string | null {
  const type = contentType.split(";")[0].trim().toLowerCase();
  return /^(image|video)\/[a-z0-9][a-z0-9.+-]{0,100}$/.test(type) ? type : null;
}

/** Lower-cased `type/subtype`; anything empty or malformed becomes application/octet-stream. */
export function normalizeContentType(contentType: string): string {
  const type = contentType.split(";")[0].trim().toLowerCase();
  return /^[a-z0-9][a-z0-9!#$&^_.+-]{0,100}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,100}$/.test(type)
    ? type
    : "application/octet-stream";
}

/** Areas that accept any file type; the others take images only. */
export function acceptsAnyFile(area: FileArea): boolean {
  return area === "comments" || area === "references" || area === "drive" || area === "recipes";
}

/**
 * Validates an upload for an area and returns its normalised content type. Throws a readable
 * error when a file of this type / size may not be stored there.
 */
export function checkUpload(area: FileArea, contentType: string, size: number): string {
  const type = acceptsAnyFile(area)
    ? normalizeContentType(contentType)
    : normalizeMediaType(contentType);
  if (!type || (!acceptsAnyFile(area) && !type.startsWith("image/"))) {
    throw new Error("Only images can be uploaded here");
  }
  if (!Number.isInteger(size) || size <= 0) throw new Error("The file is empty");
  if (area === "drive") {
    if (size > MAX_DRIVE_FILE_BYTES) throw new Error("Too large: Drive files are capped at 5 GB");
    return type;
  }
  if (type.startsWith("image/") && size > MAX_IMAGE_BYTES) {
    throw new Error("Too large: images are capped at 50 MB");
  }
  if (size > MAX_FILE_BYTES) throw new Error("Too large: files are capped at 1 GB");
  return type;
}

export function checkPreview(contentType: string, size: number) {
  if (contentType.toLowerCase() !== "image/webp") throw new Error("Previews must be WebP");
  if (!Number.isInteger(size) || size <= 0) throw new Error("The preview is empty");
  if (size > MAX_PREVIEW_BYTES) throw new Error("The preview is too large");
}

/**
 * Object-key extension: from the content type for images / videos and known types, else from
 * the original filename (".pdf", ".zip"…), else "bin".
 */
export function extensionForUpload(contentType: string, name: string | undefined): string {
  if (/^(image|video)\//.test(contentType) || EXTENSIONS[contentType]) {
    return extensionFor(contentType);
  }
  const fromName = /\.([A-Za-z0-9]{1,8})$/.exec(name ?? "")?.[1]?.toLowerCase();
  return fromName ?? extensionFor(contentType);
}

/** A fresh, unguessable object key: `<area>/<yyyy>/<mm>/<uuid>.<ext>`. */
export function newObjectKey(area: FileArea, contentType: string, ext?: string): string {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${area}/${yyyy}/${mm}/${crypto.randomUUID()}.${ext ?? extensionFor(contentType)}`;
}

/** The display-preview key that belongs to an original key. */
export function previewKeyFor(key: string): string {
  return key.replace(/\.[a-z0-9]+$/, ".preview.webp");
}

export function parseObjectKey(key: string): { area: FileArea; ext: string } | null {
  const m = KEY_RE.exec(key);
  return m ? { area: m[1] as FileArea, ext: m[5] } : null;
}

// ---------------------------------------------------------------- configuration

type ServiceAccount = { client_email: string; private_key: string };
type Config = { bucket: string; account: ServiceAccount };

/** Bucket name, or null when storage is not configured (queries degrade to null URLs). */
export function bucketName(): string | null {
  return process.env.GCS_BUCKET?.trim() || null;
}

function config(): Config {
  const bucket = bucketName();
  const raw = process.env.GCS_SERVICE_ACCOUNT_JSON;
  if (!bucket || !raw) throw new Error(NOT_CONFIGURED);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(NOT_CONFIGURED);
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as ServiceAccount).client_email !== "string" ||
    typeof (parsed as ServiceAccount).private_key !== "string"
  ) {
    throw new Error(NOT_CONFIGURED);
  }
  const { client_email, private_key } = parsed as ServiceAccount;
  return { bucket, account: { client_email, private_key } };
}

/** Public URL of an object (the bucket is publicly readable by exact URL). */
export function publicObjectUrl(key: string): string | null {
  const bucket = bucketName();
  return bucket ? `https://${HOST}/${bucket}/${key}` : null;
}

// ---------------------------------------------------------------- V4 signing

let cachedKey: { pem: string; key: CryptoKey } | null = null;

async function signingKey(pem: string): Promise<CryptoKey> {
  if (cachedKey?.pem === pem) return cachedKey.key;
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s+/g, "");
  const binary = atob(b64);
  const der = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) der[i] = binary.charCodeAt(i);
  const key = await crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  cachedKey = { pem, key };
  return key;
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** RFC 3986 encoding, as GCS canonicalises it (encodeURIComponent leaves !'()* alone). */
function rfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

type SignOptions = {
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  key: string;
  /** Seconds the URL stays valid (max 7 days). */
  expiresIn: number;
  /** Headers the request must send with exactly these values (names are case-insensitive). */
  headers?: Record<string, string>;
  query?: Record<string, string>;
};

/** A V4 signed URL for one object in the configured bucket. */
export async function signedUrl(options: SignOptions): Promise<string> {
  const { bucket, account } = config();
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const scope = `${timestamp.slice(0, 8)}/auto/storage/goog4_request`;

  const headers: Record<string, string> = { host: HOST };
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    headers[name.toLowerCase()] = value.trim();
  }
  const headerNames = Object.keys(headers).sort();
  const signedHeaders = headerNames.join(";");

  const query: Record<string, string> = {
    "X-Goog-Algorithm": "GOOG4-RSA-SHA256",
    "X-Goog-Credential": `${account.client_email}/${scope}`,
    "X-Goog-Date": timestamp,
    "X-Goog-Expires": String(options.expiresIn),
    "X-Goog-SignedHeaders": signedHeaders,
    ...options.query,
  };
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(query[k])}`)
    .join("&");
  const path = `/${bucket}/${options.key.split("/").map(rfc3986).join("/")}`;

  const canonicalRequest = [
    options.method,
    path,
    canonicalQuery,
    headerNames.map((n) => `${n}:${headers[n]}\n`).join(""),
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRequest));
  const stringToSign = ["GOOG4-RSA-SHA256", timestamp, scope, hex(digest)].join("\n");
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    await signingKey(account.private_key),
    new TextEncoder().encode(stringToSign),
  );
  return `https://${HOST}${path}?${canonicalQuery}&X-Goog-Signature=${hex(signature)}`;
}

/** Signed PUT for a browser upload; `headers` must be sent verbatim with the request. */
export async function signedUpload(
  key: string,
  contentType: string,
  size: number,
): Promise<{ key: string; url: string; headers: Record<string, string> }> {
  const headers = {
    "Content-Type": contentType,
    "Cache-Control": IMMUTABLE_CACHE_CONTROL,
    "x-goog-content-length-range": `${size},${size}`,
  };
  // An hour to start the upload: large videos on slow links take a while to get going.
  const url = await signedUrl({ method: "PUT", key, expiresIn: 3600, headers });
  return { key, url, headers };
}

/** Server-side upload of bytes (unfurl thumbnails, migration). */
export async function putObject(key: string, body: Blob, contentType: string): Promise<void> {
  const headers = { "Content-Type": contentType, "Cache-Control": IMMUTABLE_CACHE_CONTROL };
  const url = await signedUrl({ method: "PUT", key, expiresIn: 900, headers });
  const res = await fetch(url, { method: "PUT", headers, body });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Storage upload failed (${res.status}): ${detail}`);
  }
}

/** Deletes an object; a missing object counts as deleted. */
export async function deleteObject(key: string): Promise<void> {
  const url = await signedUrl({ method: "DELETE", key, expiresIn: 300 });
  const res = await fetch(url, { method: "DELETE" });
  if (!res.ok && res.status !== 404) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Storage delete failed (${res.status}): ${detail}`);
  }
}

/** `attachment` Content-Disposition with an ASCII fallback and a UTF-8 filename. */
export function attachmentDisposition(filename: string): string {
  const clean = filename.replace(/[\r\n"\\/]/g, "_").trim() || "download";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${rfc3986(clean)}`;
}
