"""Builds app/favicon.ico from the BBC Cafe icon PNGs (16, 32, 48 px; D-108).

An .ico file may hold PNG images directly, so no image library is needed.
Run from the repo root: python3 scripts/brand/make-favicon.py
"""
import struct
from pathlib import Path

SIZES = [16, 32, 48]
root = Path(__file__).resolve().parents[2]
images = [(s, (root / "brand" / "bbc" / f"bbc-icon-{s}.png").read_bytes()) for s in SIZES]

header = struct.pack("<HHH", 0, 1, len(images))
offset = 6 + 16 * len(images)
entries = b""
for size, data in images:
    # width, height, colours, reserved, planes, bits per pixel, bytes, offset
    entries += struct.pack("<BBBBHHII", size, size, 0, 0, 1, 32, len(data), offset)
    offset += len(data)

(root / "app" / "favicon.ico").write_bytes(header + entries + b"".join(d for _, d in images))
print("wrote app/favicon.ico")
