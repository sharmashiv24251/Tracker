const DEFAULT_MAX_DIMENSION = 1024;
const WEBP_QUALITY = 0.82;

export type CompressOptions = {
  /** Longest side in pixels after downscaling. Defaults to 1024. */
  maxDimension?: number;
};

export type CompressedImage = {
  blob: Blob;
  width: number;
  height: number;
};

/**
 * Downscales an image to fit within `maxDimension` (default 1024) on its longest side and
 * re-encodes it as WebP, entirely on the client, before it ever reaches the network.
 * Also returns the encoded pixel size.
 */
export async function compressImage(
  file: Blob,
  options: CompressOptions = {},
): Promise<CompressedImage> {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not supported in this browser");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", WEBP_QUALITY),
  );
  if (!blob) throw new Error("Failed to encode image");
  return { blob, width, height };
}

/**
 * Downscales an image to fit within 1024x1024 (or `maxDimension`) and re-encodes it as WebP,
 * entirely on the client, before it ever reaches the network.
 */
export async function compressImageToWebp(
  file: Blob,
  options: CompressOptions = {},
): Promise<Blob> {
  return (await compressImage(file, options)).blob;
}
