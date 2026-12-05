/**
 * Dish photos are prepared in the browser (§5.2, §12): Supabase's server-side
 * image transforms need a paid plan, so before upload every photo becomes a
 * 960 px main image and a 320 px thumbnail (longer side), both WebP. Only
 * JPEG, PNG and WebP files up to 5 MB are accepted.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAIN_MAX_PX = 960;
export const THUMB_MAX_PX = 320;

/** Why a file can't be used, or null when it's fine. */
export function photoFileProblem(file: { type: string; size: number }): string | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    return "Choose a JPEG, PNG or WebP photo.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return "The photo is larger than 5 MB. Choose a smaller one.";
  }
  return null;
}

/** Scales (width, height) down so the longer side is at most `max`. Never enlarges. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) throw new Error("Image has no size");
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * The storage paths for a new photo: dishes/<uuid>.webp and
 * dishes/<uuid>-thumb.webp (the same rule as the menu_items CHECKs).
 */
export function newPhotoPaths(id: string): { photoPath: string; thumbPath: string } {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("Not a uuid");
  return { photoPath: `dishes/${id}.webp`, thumbPath: `dishes/${id}-thumb.webp` };
}

export type ResizedPhoto = { main: Blob; thumb: Blob };

async function draw(bitmap: ImageBitmap, width: number, height: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  if (!blob || blob.type !== "image/webp") throw new Error("This browser can't make WebP images");
  return blob;
}

/** Decodes the file (respecting EXIF rotation) and returns the main image and the thumbnail. Browser only. */
export async function resizePhoto(file: Blob): Promise<ResizedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const main = fitWithin(bitmap.width, bitmap.height, MAIN_MAX_PX);
    const thumb = fitWithin(bitmap.width, bitmap.height, THUMB_MAX_PX);
    const [mainBlob, thumbBlob] = await Promise.all([
      draw(bitmap, main.width, main.height),
      draw(bitmap, thumb.width, thumb.height),
    ]);
    return { main: mainBlob, thumb: thumbBlob };
  } finally {
    bitmap.close();
  }
}
