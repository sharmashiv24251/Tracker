"use client";

import { useAction, useMutation } from "convex/react";
import { useCallback } from "react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { useIdentity } from "./identity";
import { PreparedImage, prepareImage } from "./image";

/**
 * A stored file: an `Id<"files">` (Google Cloud Storage), or a legacy Convex `_storage` id
 * on data that has not been migrated yet.
 */
export type FileRef = Id<"files"> | Id<"_storage">;

export type UploadArea = "tasks" | "comments" | "references" | "whiteboard";
export type FileKind = "image" | "video" | "file";

export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
/** Videos and any other file. */
export const MAX_FILE_BYTES = 1024 * 1024 * 1024;

/** Areas where any file may be uploaded; the others take images only. */
export function acceptsAnyFile(area: UploadArea): boolean {
  return area === "comments" || area === "references";
}

export function fileKind(contentType: string | null | undefined): FileKind {
  if (contentType?.startsWith("image/")) return "image";
  if (contentType?.startsWith("video/")) return "video";
  return "file";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** A human-readable reason the file can't be uploaded to `area`, or null when it is fine. */
export function validateUpload(file: File, area: UploadArea): string | null {
  const kind = fileKind(file.type);
  if (!acceptsAnyFile(area) && kind !== "image") return "Only images can be added here";
  if (file.size === 0) return "This file is empty";
  if (kind === "image" && file.size > MAX_IMAGE_BYTES) {
    return `Too large (${formatBytes(file.size)}) — images are capped at 50 MB`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `Too large (${formatBytes(file.size)}) — files are capped at 1 GB`;
  }
  return null;
}

export type UploadedFile = {
  fileId: Id<"files">;
  contentType: string;
  /** Original pixel size for images the browser could decode. */
  width: number | null;
  height: number | null;
  /** The WebP display copy that was uploaded, if any (handy for an instant local preview). */
  preview: Blob | null;
};

type SignedPut = { key: string; url: string; headers: Record<string, string> };

/** PUTs a blob straight to the bucket with a signed URL, reporting bytes sent. */
function putWithProgress(
  target: SignedPut,
  body: Blob,
  onProgress?: (loaded: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", target.url);
    for (const [name, value] of Object.entries(target.headers)) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("Upload failed"));
    };
    xhr.onerror = () => reject(new Error("Upload failed — check your connection"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    xhr.send(body);
  });
}

/**
 * Uploads a file to the bucket at full quality: the original bytes go up untouched; large
 * images also get a small WebP display preview. Returns the new `files` id, which the task /
 * comment / reference / whiteboard mutations accept. `onProgress` gets 0..1.
 */
export function useUpload(area: UploadArea) {
  const createUpload = useAction(api.files.createUpload);
  const finalize = useMutation(api.files.finalize);
  const { me } = useIdentity();
  const meId = me?._id;

  return useCallback(
    async (
      file: File,
      onProgress?: (fraction: number) => void,
      /** Pass when the caller already ran `prepareImage(file)`, to skip a second decode. */
      alreadyPrepared?: PreparedImage,
    ): Promise<UploadedFile> => {
      const problem = validateUpload(file, area);
      if (problem) throw new Error(problem);

      const prepared: PreparedImage =
        alreadyPrepared ??
        (fileKind(file.type) === "image"
          ? await prepareImage(file)
          : { width: null, height: null, preview: null });
      const preview = prepared.preview;

      const signed = await createUpload({
        area,
        contentType: file.type,
        size: file.size,
        name: file.name || undefined,
        preview: preview ? { contentType: "image/webp", size: preview.size } : undefined,
      });

      const total = file.size + (preview?.size ?? 0);
      let sentOriginal = 0;
      let sentPreview = 0;
      const report = () => onProgress?.(total > 0 ? (sentOriginal + sentPreview) / total : 1);
      await Promise.all([
        putWithProgress(signed.original, file, (n) => {
          sentOriginal = n;
          report();
        }),
        signed.preview && preview
          ? putWithProgress(signed.preview, preview, (n) => {
              sentPreview = n;
              report();
            })
          : Promise.resolve(),
      ]);

      const fileId = await finalize({
        key: signed.original.key,
        previewKey: signed.preview?.key,
        contentType: signed.contentType,
        size: file.size,
        name: file.name || undefined,
        width: prepared.width ?? undefined,
        height: prepared.height ?? undefined,
        uploadedById: meId,
      });
      return {
        fileId,
        contentType: signed.contentType,
        width: prepared.width,
        height: prepared.height,
        preview,
      };
    },
    [area, createUpload, finalize, meId],
  );
}

/**
 * Downloads the original of a stored file under its original filename (signed
 * `Content-Disposition: attachment` URL). Legacy Convex files open their URL instead.
 */
export function useDownloadFile() {
  const downloadUrl = useAction(api.files.downloadUrl);
  return useCallback(
    async (fileId: FileRef) => {
      const url = await downloadUrl({ fileId });
      if (!url) throw new Error("This file is no longer available");
      if (url.includes("X-Goog-Signature")) {
        // An attachment response downloads in place; the page stays where it is.
        window.location.assign(url);
      } else {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    },
    [downloadUrl],
  );
}
