"""Prepare the common CJK subset or rasterize fonts with Pillow for the Worker."""
import base64
import pathlib
import json
import sys
import zlib

if len(sys.argv) == 1:
    codepoints = set(range(32, 256)) | set(range(0x2000, 0x2070)) | set(range(0x3000, 0x3040)) | set(range(0xFF00, 0xFFF0))
    for a in range(0xA1, 0xF8):
        for b in range(0xA1, 0xFF):
            try:
                codepoints.add(ord(bytes((a, b)).decode("gb2312")))
            except UnicodeDecodeError:
                pass
    print("\n".join(f"{code:04X}" for code in sorted(codepoints)))
else:
    from PIL import Image, ImageDraw, ImageFont
    blocks = {}
    seen = set()
    for i in range(1, len(sys.argv), 2):
        font = ImageFont.truetype(sys.argv[i], 38)
        charset = [int(code, 16) for code in pathlib.Path(sys.argv[i + 1]).read_text().split()]
        missing = bytes(font.getmask(chr(0x10FFFF)))
        for code in charset:
            if code in seen:
                continue
            char = chr(code)
            if not char.isspace() and bytes(font.getmask(char)) == missing:
                continue
            width = max(3, min(48, int(font.getlength(char) + 0.999) + 2))
            canvas = Image.new("L", (width, 48))
            ImageDraw.Draw(canvas).text((1, 36), char, font=font, fill=255, anchor="ls")
            pixels = canvas.tobytes()
            output_raw = blocks.setdefault(code >> 9, bytearray())
            output_raw.extend((code >> 8, code & 255, width))
            output_raw.extend(((pixels[j] + 8) // 17 << 4) | ((pixels[j + 1] + 8) // 17)
                              for j in range(0, len(pixels), 2))
            seen.add(code)
    assert len(seen) > 6000
    assert {ord(c) for c in "800×450中文示例"}.issubset(seen)
    content = json.dumps({i:base64.b64encode(zlib.compress(block, 9)).decode("ascii")
                          for i, block in sorted(blocks.items())}, separators=(",", ":"))
    output = pathlib.Path(__file__).resolve().parents[1] / "worker" / "smooth-glyphs.js"
    output.write_text("// Raster subset of Noto Sans SC; SIL OFL 1.1, see third-party/NOTO.md.\n"
                      f'export const FONT_SMOOTH_ZLIB = {content};\n', encoding="ascii")
    print(f"Packed {len(seen)} outline-rendered glyphs, {len(content)} encoded bytes")
