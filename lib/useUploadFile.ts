"use client";

import { useCallback } from "react";
import { Id } from "@/convex/_generated/dataModel";
import { FileKind, UploadArea, fileKind, useUpload, validateUpload as validateFor } from "./upload";

export { MAX_FILE_BYTES, MAX_IMAGE_BYTES, formatBytes } from "./upload";

export type UploadKind = FileKind;

export type UploadedFile = { fileId: Id<"files">; mimeType: string };

/** "image" / "video" / "file" (any other type) for a file being added as a reference. */
export function uploadKind(file: File): UploadKind {
  return fileKind(file.type);
}

/** A human-readable reason the file can't be saved as a reference, or null when it is fine. */
export function validateUpload(file: File): string | null {
  return validateFor(file, "references");
}

/**
 * Uploads any file (references by default) at full quality to the bucket, reporting
 * progress (0..1). Throws a readable Error when the file is not accepted.
 */
export function useUploadFile(area: UploadArea = "references") {
  const upload = useUpload(area);
  const uploadFile = useCallback(
    async (file: File, onProgress?: (fraction: number) => void): Promise<UploadedFile> => {
      const { fileId, contentType } = await upload(file, onProgress);
      return { fileId, mimeType: contentType };
    },
    [upload],
  );
  return { uploadFile };
}
