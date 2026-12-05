/**
 * Uploads a dish photo from the admin's browser (§5.2): checks the file,
 * resizes it to the 960 px photo and the 320 px thumbnail (WebP), and puts
 * both in the menu-photos bucket with the admin's own session. The storage
 * policies let only active admins write (supabase/migrations/*_menu_photos_storage.sql).
 *
 * Returns the two storage paths for admin_save_dish, or a message to show.
 * Browser only. Not verifiable on the build machine (no Supabase project).
 */
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { MENU_PHOTOS_BUCKET } from "./bucket";
import { newPhotoPaths, photoFileProblem, resizePhoto } from "./resize";

export { MENU_PHOTOS_BUCKET };

export type UploadResult = { ok: true; photoPath: string; thumbPath: string } | { ok: false; message: string };

export async function uploadDishPhoto(file: File): Promise<UploadResult> {
  const problem = photoFileProblem(file);
  if (problem) return { ok: false, message: problem };

  const supabase = createSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: "Photos can be added once the canteen's online system is set up." };

  let resized;
  try {
    resized = await resizePhoto(file);
  } catch {
    return { ok: false, message: "That photo couldn't be read. Try another JPEG, PNG or WebP file." };
  }

  const { photoPath, thumbPath } = newPhotoPaths(crypto.randomUUID());
  const bucket = supabase.storage.from(MENU_PHOTOS_BUCKET);
  const options = { contentType: "image/webp", cacheControl: "31536000", upsert: false };
  const main = await bucket.upload(photoPath, resized.main, options);
  if (main.error) return { ok: false, message: "The photo didn't upload. Check your connection, then try again." };
  const thumb = await bucket.upload(thumbPath, resized.thumb, options);
  if (thumb.error) {
    await bucket.remove([photoPath]);
    return { ok: false, message: "The photo didn't upload. Check your connection, then try again." };
  }
  return { ok: true, photoPath, thumbPath };
}
