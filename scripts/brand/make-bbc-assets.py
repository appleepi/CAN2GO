"""Builds the BBC Cafe logo files from the owner's logo (D-108).

Input: brand/bbc/bbc-logo.jpg, the cafe's own 960 x 960 logo (cream #EEE3C7
background, black "BBC", red "Cafe", the "BREW. BITE. CONNECT." box). It is
kept as it is; nothing is redrawn.

Every pixel of the JPG is a mix of three inks: cream, black and red. The script
solves that mix per pixel (least squares), which gives a clean alpha channel
without a halo, and then re-inks it:
  - light  : black and red on transparent, for cream or paper backgrounds
  - on-ink : black becomes cream, red stays red, for the ink header. In the
             tagline box this swaps black and cream, exactly as an inverted
             print would (cream box with ink words, ink box with cream words).
Crops: the lockup (letters + tagline box), the wordmark (letters only; the box
is left out because its words are unreadable at header size) and a square app
icon ("BBC" alone, as on the cafe's wall, on cream).

Run from the repo root (needs Pillow and NumPy): python3 scripts/brand/make-bbc-assets.py
Then python3 scripts/brand/make-favicon.py for app/favicon.ico.
"""
from pathlib import Path

import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[2]
src = root / "brand" / "bbc" / "bbc-logo.jpg"
out_brand = root / "brand" / "bbc"
out_public = root / "public" / "brand"

CREAM = np.array([0xEE, 0xE3, 0xC7], dtype=float)
BLACK = np.array([0x1F, 0x1F, 0x1F], dtype=float)
RED = np.array([0xFD, 0x33, 0x33], dtype=float)

# Regions of the 960 px original (measured): the tagline box and the crops.
BOX = (344, 551, 685, 647)  # x0, y0, x1, y1
LOCKUP = (48, 301, 925, 661)
WORDMARK = (48, 301, 925, 621)
ICON_LETTERS = (56, 329, 512, 550)  # "BBC" with the red C behind it, before the "a"

img = np.asarray(Image.open(src).convert("RGB"), dtype=float)
h, w, _ = img.shape

# p - cream = k (black - cream) + r (red - cream), solved for k and r.
basis = np.stack([BLACK - CREAM, RED - CREAM], axis=1)  # 3 x 2
coef, *_ = np.linalg.lstsq(basis, (img - CREAM).reshape(-1, 3).T, rcond=None)
k, r = (np.clip(c.reshape(h, w), 0, 1) for c in coef)
total = k + r
over = total > 1
k[over] /= total[over]
r[over] /= total[over]


def clean(alpha: np.ndarray) -> np.ndarray:
    """JPEG noise: near-empty pixels become empty, near-solid ones solid."""
    alpha = np.where(alpha < 0.06, 0, alpha)
    return np.where(alpha > 0.94, 1, alpha)


def render(k: np.ndarray, r: np.ndarray, black_as: np.ndarray) -> Image.Image:
    alpha = clean(k + r)
    safe = np.where(alpha > 0, k + r, 1)[..., None]
    rgb = (k[..., None] * black_as + r[..., None] * RED) / safe
    rgba = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).round().astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


x0, y0, x1, y1 = BOX
k_letters = k.copy()
k_letters[y0:y1, x0:x1] = 0  # the box's black (fill, frame, words) goes
# Red letters cross the box; keep only pixels there that are really red (JPEG
# ringing around the box's words solves to a little "red" too).
r_letters = r.copy()
reddish = (img[..., 0] - img[..., 1]) > 70
r_letters[y0:y1, x0:x1] = np.where(reddish[y0:y1, x0:x1], r[y0:y1, x0:x1], 0)

variants = {
    "bbc-lockup": (render(k, r, BLACK), LOCKUP),
    "bbc-lockup-on-ink": (render(k, r, CREAM), LOCKUP),
    "bbc-wordmark": (render(k_letters, r_letters, BLACK), WORDMARK),
    "bbc-wordmark-on-ink": (render(k_letters, r_letters, CREAM), WORDMARK),
}

out_brand.mkdir(parents=True, exist_ok=True)
out_public.mkdir(parents=True, exist_ok=True)

for name, (image, box) in variants.items():
    crop = image.crop(box)
    crop.save(out_brand / f"{name}.png", optimize=True)  # full resolution, for documents
    # Web size: 3x the largest size the app shows (header wordmark 40 px tall,
    # lockup 240 px wide), WebP with alpha.
    web_w = 720 if name.startswith("bbc-lockup") else 420
    web = crop.resize((web_w, round(crop.height * web_w / crop.width)), Image.Resampling.LANCZOS)
    web.save(out_public / f"{name}.webp", "WEBP", quality=90, method=6)
    print(f"{name}: {crop.size} -> {web.size}")

# Square app icon: "BBC" (as on the cafe wall) on the logo's cream.
letters = render(k, r, BLACK).crop(ICON_LETTERS)
base = 1024
icon = Image.new("RGBA", (base, base), tuple(int(c) for c in CREAM) + (255,))
fit = int(base * 0.86)
scaled = letters.resize((fit, round(letters.height * fit / letters.width)), Image.Resampling.LANCZOS)
icon.alpha_composite(scaled, ((base - scaled.width) // 2, (base - scaled.height) // 2))
for size in (16, 32, 48, 64, 180, 192, 512):
    icon.resize((size, size), Image.Resampling.LANCZOS).save(out_brand / f"bbc-icon-{size}.png", optimize=True)
for size in (192, 512):
    icon.resize((size, size), Image.Resampling.LANCZOS).save(out_public / f"bbc-icon-{size}.png", optimize=True)
icon.resize((512, 512), Image.Resampling.LANCZOS).save(root / "app" / "icon.png", optimize=True)
icon.resize((180, 180), Image.Resampling.LANCZOS).save(root / "app" / "apple-icon.png", optimize=True)
print("icons: brand/bbc/bbc-icon-*.png, public/brand/bbc-icon-{192,512}.png, app/icon.png, app/apple-icon.png")
