"use client";

import { useCallback } from "react";
import { Id } from "@/convex/_generated/dataModel";
import { UploadArea, useUpload } from "./upload";

/**
 * Uploads an image at full quality (plus a display preview when it is large) and returns its
 * `files` id. See `useUpload`.
 */
export function useUploadImage({ area }: { area: Exclude<UploadArea, "references"> }) {
  const upload = useUpload(area);
  return useCallback(
    async (file: File, onProgress?: (fraction: number) => void): Promise<Id<"files">> =>
      (await upload(file, onProgress)).fileId,
    [upload],
  );
}
