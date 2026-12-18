"use client";

import { FunctionReturnType } from "convex/server";
import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";

export type DriveListing = NonNullable<FunctionReturnType<typeof api.drive.list>>;
export type DriveFolder = DriveListing["folders"][number];
export type DriveFile = DriveListing["files"][number];
export type Crumb = DriveListing["breadcrumbs"][number];

export type DriveItem =
  | { kind: "folder"; folder: DriveFolder; path?: Crumb[] }
  | { kind: "file"; file: DriveFile; path?: Crumb[] };

export type SortKey = "name" | "newest" | "size";
export type ViewMode = "grid" | "list";

/** Internal drag payload type (moving items between folders). */
export const DRAG_TYPE = "application/x-envo-drive-item";
export type DragPayload = { kind: "folder"; id: Id<"driveFolders"> } | { kind: "file"; id: Id<"driveFiles"> };

export function readDragPayload(data: DataTransfer): DragPayload | null {
  try {
    const raw = data.getData(DRAG_TYPE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DragPayload;
    return parsed && (parsed.kind === "folder" || parsed.kind === "file") ? parsed : null;
  } catch {
    return null;
  }
}

export function itemKey(item: DriveItem): string {
  return item.kind === "folder" ? item.folder._id : item.file._id;
}

export function itemName(item: DriveItem): string {
  return item.kind === "folder" ? item.folder.name : item.file.name;
}

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

export type MediaKind = "image" | "video" | "audio" | "pdf" | "other";

export function mediaKind(contentType: string | null | undefined, name: string): MediaKind {
  const type = contentType ?? "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  if (type === "application/pdf" || extensionOf(name) === "pdf") return "pdf";
  return "other";
}

/** Can the browser show a thumbnail without pulling a huge original? */
export function thumbnailUrl(file: DriveFile): string | null {
  const f = file.file;
  if (!f.url || !f.contentType?.startsWith("image/")) return null;
  const hasPreview = f.previewUrl !== null && f.previewUrl !== f.url;
  if (hasPreview) return f.previewUrl;
  // No preview: only small originals are loaded as thumbnails.
  return (f.size ?? Infinity) <= 8 * 1024 * 1024 ? f.url : null;
}

const ARCHIVES = new Set(["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "dmg", "iso"]);
const SHEETS = new Set(["xls", "xlsx", "csv", "numbers", "ods", "tsv"]);
const SLIDES = new Set(["ppt", "pptx", "key", "odp"]);
const DOCS = new Set(["doc", "docx", "txt", "md", "rtf", "pages", "odt", "pdf"]);
const CODE = new Set(["js", "ts", "tsx", "jsx", "json", "html", "css", "py", "sh", "xml", "yml", "yaml", "sql", "go", "rs", "java", "swift"]);

const TONES = {
  image: "bg-[#103227] text-[#3ecf94]",
  video: "bg-[#2a1f45] text-[#a98bf5]",
  audio: "bg-[#3a2a10] text-[#e4a341]",
  pdf: "bg-[#3a1f21] text-[#f2555a]",
  sheet: "bg-[#103227] text-[#3ecf94]",
  slides: "bg-[#3a2410] text-[#f08a4b]",
  doc: "bg-[#1a2340] text-[#6f95ff]",
  archive: "bg-[#1f1f24] text-[#b4b4bb]",
  other: "bg-surface-hover text-muted-strong",
} as const;

function iconFor(contentType: string | null | undefined, name: string) {
  const ext = extensionOf(name);
  const kind = mediaKind(contentType, name);
  if (kind === "image") return { Icon: FileImage, tone: TONES.image };
  if (kind === "video") return { Icon: FileVideo, tone: TONES.video };
  if (kind === "audio") return { Icon: FileAudio, tone: TONES.audio };
  if (kind === "pdf") return { Icon: FileText, tone: TONES.pdf };
  if (SHEETS.has(ext)) return { Icon: FileSpreadsheet, tone: TONES.sheet };
  if (SLIDES.has(ext)) return { Icon: Presentation, tone: TONES.slides };
  if (ARCHIVES.has(ext)) return { Icon: FileArchive, tone: TONES.archive };
  if (CODE.has(ext)) return { Icon: FileCode, tone: TONES.doc };
  if (DOCS.has(ext) || contentType?.startsWith("text/")) return { Icon: FileText, tone: TONES.doc };
  return { Icon: FileIcon, tone: TONES.other };
}

/** A small rounded type badge (icon on a tinted square). */
export function FileTypeIcon({
  name,
  contentType,
  size = "md",
}: {
  name: string;
  contentType: string | null | undefined;
  size?: "sm" | "md";
}) {
  const { Icon, tone } = iconFor(contentType, name);
  const box = size === "sm" ? "size-7 rounded-md" : "size-8 rounded-lg";
  return (
    <span className={`flex shrink-0 items-center justify-center ${box} ${tone}`}>
      <Icon size={size === "sm" ? 14 : 16} />
    </span>
  );
}

/** Large icon + extension label for grid tiles without a thumbnail. */
export function FileTypeArt({
  name,
  contentType,
}: {
  name: string;
  contentType: string | null | undefined;
}) {
  const { Icon, tone } = iconFor(contentType, name);
  const ext = extensionOf(name);
  return (
    <div className={`flex h-full w-full flex-col items-center justify-center gap-1.5 ${tone}`}>
      <Icon size={30} strokeWidth={1.6} />
      {ext && (
        <span className="font-mono text-[10px] font-medium uppercase tracking-wider opacity-80">{ext}</span>
      )}
    </div>
  );
}

export function formatDate(ms: number, now: number = Date.now()): string {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const diff = now - ms;
  if (diff < 60_000) return "Just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000 && d.getDate() === new Date(now).getDate()) {
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function sortFolders<T extends DriveFolder>(folders: T[], sort: SortKey): T[] {
  const out = [...folders];
  if (sort === "newest") out.sort((a, b) => b._creationTime - a._creationTime);
  else out.sort((a, b) => collator.compare(a.name, b.name));
  return out;
}

export function sortFiles<T extends DriveFile>(files: T[], sort: SortKey): T[] {
  const out = [...files];
  if (sort === "newest") out.sort((a, b) => b._creationTime - a._creationTime);
  else if (sort === "size") out.sort((a, b) => (b.file.size ?? 0) - (a.file.size ?? 0));
  else out.sort((a, b) => collator.compare(a.name, b.name));
  return out;
}

/** A key typed into a text field, or a modal / menu in front: global shortcuts stay out. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

export function otherLayerOpen(): boolean {
  return (
    document.querySelector(".animate-overlay-in") !== null ||
    document.querySelector(".card-shadow-lg.fixed") !== null
  );
}
