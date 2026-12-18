"use client";

import { useCallback } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { compressImageToWebp } from "./image";

/** Longest side of uploaded reference images after client-side compression. */
export const REFERENCE_IMAGE_MAX_DIMENSION = 2048;
/** Videos are uploaded untouched, up to this size. */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
/** Hard cap for an image before compression (anything bigger is almost certainly a mistake). */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

export type UploadKind = "image" | "video";

export type UploadedFile = { storageId: Id<"_storage">; mimeType: string };

/** "image" / "video" for files we accept as references, else null. */
export function uploadKind(file: File): UploadKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  return null;
}

/** A human-readable reason the file can't be uploaded, or null when it is fine. */
export function validateUpload(file: File): string | null {
  const kind = uploadKind(file);
  if (!kind) return "Only images and videos can be saved";
  if (kind === "video" && file.size > MAX_VIDEO_BYTES) {
    return `Too large (${formatBytes(file.size)}) — videos are capped at 100 MB`;
  }
  if (kind === "image" && file.size > MAX_IMAGE_BYTES) {
    return `Too large (${formatBytes(file.size)}) — images are capped at 50 MB`;
  }
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** GIFs keep their animation and SVGs stay vector: both are uploaded as-is. */
function shouldCompress(file: File): boolean {
  return file.type !== "image/gif" && file.type !== "image/svg+xml";
}

/** POSTs a blob to a Convex upload URL, reporting progress (0..1). */
function postWithProgress(
  url: string,
  body: Blob,
  contentType: string,
  onProgress?: (fraction: number) => void,
): Promise<Id<"_storage">> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error("Upload failed"));
        return;
      }
      try {
        const { storageId } = JSON.parse(xhr.responseText) as { storageId: Id<"_storage"> };
        resolve(storageId);
      } catch {
        reject(new Error("Upload failed"));
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed — check your connection"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    xhr.send(body);
  });
}

/**
 * Uploads an image or video to Convex storage. Images are re-encoded client-side as WebP
 * (≤ 2048px); GIFs, SVGs and videos are uploaded untouched. Throws a readable Error when the
 * file is not accepted (see `validateUpload`).
 */
export function useUploadFile() {
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);

  const uploadFile = useCallback(
    async (file: File, onProgress?: (fraction: number) => void): Promise<UploadedFile> => {
      const problem = validateUpload(file);
      if (problem) throw new Error(problem);

      let body: Blob = file;
      let mimeType = file.type || "application/octet-stream";
      if (uploadKind(file) === "image" && shouldCompress(file)) {
        try {
          body = await compressImageToWebp(file, {
            maxDimension: REFERENCE_IMAGE_MAX_DIMENSION,
          });
          mimeType = "image/webp";
        } catch {
          // The browser can't decode it (e.g. HEIC outside Safari): upload the original.
          body = file;
        }
      }

      const uploadUrl = await generateUploadUrl();
      const storageId = await postWithProgress(uploadUrl, body, mimeType, onProgress);
      return { storageId, mimeType };
    },
    [generateUploadUrl],
  );

  return { uploadFile };
}
