/** Longest side of the display preview stored next to a full-quality image. */
export const PREVIEW_MAX_DIMENSION = 1600;
/** Originals at most this big (and ≤ PREVIEW_MAX_DIMENSION px) are shown as-is, no preview. */
export const PREVIEW_SKIP_BYTES = 400 * 1024;
const PREVIEW_MAX_BYTES = 5 * 1024 * 1024;
const WEBP_QUALITY = 0.82;

export type PreparedImage = {
  /** Pixel size of the original (after EXIF orientation), when the browser can decode it. */
  width: number | null;
  height: number | null;
  /** WebP display copy, or null when the original is small enough / can't be re-encoded. */
  preview: Blob | null;
};

async function naturalSize(file: Blob): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img.naturalWidth > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Measures an image and, when it is large, renders a WebP display preview (longest side
 * ≤ 1600 px). The original is never modified: it is uploaded untouched. No preview for GIFs
 * (animation) and SVGs (vector), for small originals, or when the browser can't decode the
 * file (e.g. HEIC outside Safari).
 */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const none: PreparedImage = { width: null, height: null, preview: null };
  if (file.type === "image/svg+xml") {
    const size = await naturalSize(file);
    return size ? { ...size, preview: null } : none;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return none;
  }
  const { width, height } = bitmap;
  const longest = Math.max(width, height);
  const small = longest <= PREVIEW_MAX_DIMENSION && file.size <= PREVIEW_SKIP_BYTES;
  if (file.type === "image/gif" || small) {
    bitmap.close();
    return { width, height, preview: null };
  }

  try {
    const scale = Math.min(1, PREVIEW_MAX_DIMENSION / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return { width, height, preview: null };
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", WEBP_QUALITY),
    );
    // Browsers that can't encode WebP fall back to PNG: skip the preview then.
    const usable =
      blob !== null &&
      blob.type === "image/webp" &&
      blob.size <= PREVIEW_MAX_BYTES &&
      blob.size < file.size;
    return { width, height, preview: usable ? blob : null };
  } catch {
    return { width, height, preview: null };
  } finally {
    bitmap.close();
  }
}
