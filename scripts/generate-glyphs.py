"""Pack an unmodified bitmap subset of GNU Unifont 16.0.04 under the SIL OFL."""
import base64
import gzip
import pathlib
import sys
import zlib

def eligible(code):
    return any(a <= code <= b for a, b in (
        (0x20, 0x24F), (0x2000, 0x206F), (0x2500, 0x25FF),
        (0x3000, 0x303F), (0x3400, 0x9FFF), (0xFF00, 0xFFEF),
    ))

out = bytearray()
with gzip.open(sys.argv[1], "rt", encoding="ascii") as source:
    for line in source:
        raw, bitmap = line.strip().split(":", 1)
        code = int(raw, 16)
        if eligible(code):
            data = bytes.fromhex(bitmap)
            assert len(data) in (16, 32)
            out.extend((code >> 8, code & 255, len(data) // 2))
            out.extend(data)
packed = base64.b64encode(zlib.compress(out, 9)).decode("ascii")
destination = pathlib.Path(__file__).resolve().parents[1] / "worker" / "glyphs.js"
destination.write_text(
    "// Generated from GNU Unifont 16.0.04 under SIL OFL 1.1. See third-party/UNIFONT.md.\n"
    f'export const FONT_BITMAP_ZLIB = "{packed}";\n', encoding="ascii"
)
