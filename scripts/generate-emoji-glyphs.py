"""Pack Apache-licensed Noto Emoji assets into a shared PNG-compatible palette."""
import base64
import pathlib
import re
import sys
import zlib

from PIL import Image

root = pathlib.Path(sys.argv[1])
files = sorted(file for file in root.glob("*.png") if re.fullmatch("[a-f0-9]{4,6}", file.stem))
assert len(files) >= 30 and (root / "1f601.png").is_file()
size = 48
sheet = Image.new("RGB", (size, size * len(files)), (255, 255, 255))
icons = []
for i, file in enumerate(files):
    icon = Image.open(file).convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    icons.append(icon)
    # Use original colors on partial edges; discard fully transparent RGB.
    rgb = icon.convert("RGB")
    sheet.paste(rgb, (0, i * size), icon.getchannel("A").point(lambda a: 255 if a >= 32 else 0))
quantized = sheet.quantize(colors=96, dither=Image.Dither.NONE)
palette = quantized.getpalette()[:96 * 3]
atlas = bytearray()
for i, (file, icon) in enumerate(zip(files, icons)):
    atlas.extend(int(file.stem, 16).to_bytes(4, "big"))
    colors = quantized.crop((0, i * size, size, (i + 1) * size)).tobytes()
    for color, alpha in zip(colors, icon.getchannel("A").tobytes()):
        atlas.append(0 if alpha < 32 else (color + 1) + (128 if alpha < 192 else 0))
encoded = base64.b64encode(zlib.compress(atlas, 9)).decode("ascii")
target = pathlib.Path(__file__).resolve().parents[1] / "worker" / "emoji-glyphs.js"
target.write_text("// Subset of Noto Emoji PNGs, Apache-2.0; see third-party/EMOJI.md.\n"
                  f'export const EMOJI_ZLIB = "{encoded}";\n'
                  f"export const EMOJI_PALETTE = {palette};\n"
                  f"export const EMOJI_KEYS = {sorted(int(file.stem,16) for file in files)};\n", encoding="ascii")
print("Packed", len(files), "emoji")
