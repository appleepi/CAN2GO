import { describe, expect, it } from "vitest";
import { MAIN_MAX_PX, MAX_UPLOAD_BYTES, THUMB_MAX_PX, fitWithin, newPhotoPaths, photoFileProblem } from "./resize";

describe("dish photos are resized in the browser to 960 px + a 320 px thumbnail (§5.2, §12)", () => {
  it("uses the plan's sizes", () => {
    expect([MAIN_MAX_PX, THUMB_MAX_PX]).toEqual([960, 320]);
  });

  it("scales the longer side down to the limit, keeping the aspect ratio", () => {
    expect(fitWithin(4000, 3000, MAIN_MAX_PX)).toEqual({ width: 960, height: 720 });
    expect(fitWithin(3000, 4000, THUMB_MAX_PX)).toEqual({ width: 240, height: 320 });
    expect(fitWithin(1000, 333, THUMB_MAX_PX)).toEqual({ width: 320, height: 107 });
  });

  it("never enlarges a small photo", () => {
    expect(fitWithin(640, 480, MAIN_MAX_PX)).toEqual({ width: 640, height: 480 });
  });

  it("refuses an image without a size", () => {
    expect(() => fitWithin(0, 10, 100)).toThrow();
  });
});

describe("photoFileProblem: images only, up to 5 MB", () => {
  it("accepts JPEG, PNG and WebP up to 5 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(photoFileProblem({ type, size: MAX_UPLOAD_BYTES })).toBeNull();
    }
  });
  it("refuses other types and larger files", () => {
    for (const type of ["image/gif", "image/svg+xml", "image/heic", "application/pdf", "text/html", ""]) {
      expect(photoFileProblem({ type, size: 10 })).toMatch(/JPEG, PNG or WebP/);
    }
    expect(photoFileProblem({ type: "image/jpeg", size: MAX_UPLOAD_BYTES + 1 })).toMatch(/5 MB/);
  });
});

describe("newPhotoPaths", () => {
  it("gives the paths the database accepts (menu_items CHECKs and admin_save_dish)", () => {
    const { photoPath, thumbPath } = newPhotoPaths("3f0c1a7e-0000-4000-8000-000000000123");
    expect(photoPath).toBe("dishes/3f0c1a7e-0000-4000-8000-000000000123.webp");
    expect(thumbPath).toBe("dishes/3f0c1a7e-0000-4000-8000-000000000123-thumb.webp");
    expect(photoPath).toMatch(/^dishes\/[0-9a-f-]{36}\.webp$/);
    expect(thumbPath).toBe(photoPath.replace(".webp", "-thumb.webp"));
  });
  it("refuses anything but a uuid", () => {
    expect(() => newPhotoPaths("../../secret")).toThrow();
  });
});
