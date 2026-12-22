import { FONT_BITMAP_ZLIB } from "./glyphs.js";
import { FONT_SMOOTH_ZLIB } from "./smooth-glyphs.js";
import { EMOJI_ZLIB, EMOJI_PALETTE, EMOJI_KEYS } from "./emoji-glyphs.js";

const PNG_SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n >>> 0;
});
const CHUNK_NAMES = Object.fromEntries(["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].map(name => [name, new TextEncoder().encode(name)]));

function pngChunk(name, payload = new Uint8Array()) {
  const part = new Uint8Array(payload.length + 12);
  const view = new DataView(part.buffer);
  view.setUint32(0, payload.length);
  part.set(CHUNK_NAMES[name], 4);
  part.set(payload, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < part.length - 4; i++) crc = CRC[(crc ^ part[i]) & 255] ^ (crc >>> 8);
  view.setUint32(part.length - 4, crc ^ 0xffffffff);
  return part;
}

function decodeBase64(base64) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(base64);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function inflateAtlas(base64) {
  const bytes = decodeBase64(base64);
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
}

const atlasBlocks = new Map();
let fallbackAtlas;
function getAtlasBlock(id) {
  const compressed = FONT_SMOOTH_ZLIB[id];
  if (!compressed) return Promise.resolve(null);
  if (!atlasBlocks.has(id)) atlasBlocks.set(id, inflateAtlas(compressed).then(data => {
    const glyphs = new Map();
    for (let i = 0; i < data.length;) {
      const code = data[i] * 256 + data[i + 1];
      const width = data[i + 2];
      i += 3;
      glyphs.set(code, { width, sourceWidth: width, sourceHeight: 48, data: data.subarray(i, i + 24 * width), smooth: true });
      i += 24 * width;
    }
    return glyphs;
  }));
  return atlasBlocks.get(id);
}
function getFallbackAtlas() {
  fallbackAtlas ??= inflateAtlas(FONT_BITMAP_ZLIB).then(data => {
    const glyphs = new Map();
    for (let i = 0; i < data.length;) {
      const code = data[i] * 256 + data[i + 1];
      const width = data[i + 2];
      i += 3;
      glyphs.set(code, { width: width * 3, sourceWidth: width, sourceHeight: 16, data: data.subarray(i, i + 2 * width), smooth: false });
      i += 2 * width;
    }
    return glyphs;
  });
  return fallbackAtlas;
}
const TEXT_COLORS = 17;
const EMOJI_COLORS = 96;
const emojiKeys = new Set(EMOJI_KEYS);
let emojiAtlas;
function getEmojiAtlas() {
  emojiAtlas ??= inflateAtlas(EMOJI_ZLIB).then(data => {
    const map = new Map();
    const view = new DataView(data.buffer);
    for (let i = 0; i < data.length; i += 2308) {
      map.set(view.getUint32(i), { width: 49, data: data.subarray(i + 4, i + 2308), emoji: true });
    }
    return map;
  });
  return emojiAtlas;
}
function coverage(glyph, x, y) {
  if (x < 0 || y < 0 || x >= glyph.sourceWidth || y >= glyph.sourceHeight) return 0;
  if (!glyph.smooth) return (glyph.data[y * (glyph.sourceWidth / 8) + (x >> 3)] & (128 >> (x & 7))) ? 15 : 0;
  const index = y * glyph.sourceWidth + x;
  return (glyph.data[index >> 1] >> (index & 1 ? 0 : 4)) & 15;
}

function rgb(hex) {
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
}

async function drawText(pixels, stride, width, height, options) {
  const codes = Array.from(options.text, char => char.codePointAt(0)).filter(code => code !== 0xfe0f && code !== 0xfe0e);
  const emoji = codes.some(code => emojiKeys.has(code)) ? await getEmojiAtlas() : null;
  const ids = [...new Set(codes.filter(code => !emojiKeys.has(code)).map(code => code >> 9))];
  const atlas = new Map(await Promise.all(ids.map(async id => [id, await getAtlasBlock(id)])));
  const primary = code => emoji?.get(code) ?? atlas.get(code >> 9)?.get(code);
  const fallback = codes.some(code => !primary(code)) ? await getFallbackAtlas() : null;
  const chars = codes.map(code => primary(code) ?? fallback.get(code) ?? fallback.get(0x25a1));
  const units = chars.reduce((n, glyph) => n + glyph.width, 0);
  if (units === 0) return false;
  const fit = Math.min(width * 0.9 * 48 / units, height * 0.8);
  const intended = (options.requestedFontSize ?? Math.min(options.height * 0.25, 68)) * options.scale;
  const fontPixels = Math.floor(Math.min(fit, intended));
  if (fontPixels < 8) return false;
  const zoom = fontPixels / 48;
  const left = Math.floor((width - units * zoom) / 2);
  const top = Math.floor((height - fontPixels) / 2);
  let cursor = 0;
  for (const glyph of chars) {
    const leftEdge = left + Math.round(cursor * zoom);
    cursor += glyph.width;
    const rightEdge = left + Math.round(cursor * zoom);
    const span = rightEdge - leftEdge;
    if (glyph.emoji) {
      const inset = Math.floor(fontPixels * 0.06);
      const size = Math.max(1, Math.min(span, fontPixels) - inset * 2);
      const dx0 = leftEdge + Math.floor((span - size) / 2);
      const dy0 = top + Math.floor((fontPixels - size) / 2);
      for (let dy = 0; dy < size; dy++) {
        const sourceY = Math.min(47, Math.floor((dy + 0.5) * 48 / size));
        const row = (dy0 + dy) * stride + 1;
        for (let dx = 0; dx < size; dx++) {
          const sourceX = Math.min(47, Math.floor((dx + 0.5) * 48 / size));
          const pixel = glyph.data[sourceY * 48 + sourceX];
          const dest = row + dx0 + dx;
          if (pixel && pixels[dest]) pixels[dest] = TEXT_COLORS + (pixel & 127) - 1 + (pixel >= 128 ? EMOJI_COLORS : 0);
        }
      }
      continue;
    }
    for (let dy = 0; dy < fontPixels; dy++) {
      const sy = (dy + 0.5) * glyph.sourceHeight / fontPixels - 0.5;
      const y0 = Math.floor(sy);
      const ty = sy - y0;
      const row = (top + dy) * stride + 1;
      for (let x = leftEdge; x < rightEdge; x++) {
        if (!pixels[row + x]) continue;
        const sx = (x - leftEdge + 0.5) * glyph.sourceWidth / span - 0.5;
        const x0 = Math.floor(sx);
        const tx = sx - x0;
        const a = coverage(glyph, x0, y0) * (1 - tx) + coverage(glyph, x0 + 1, y0) * tx;
        const b = coverage(glyph, x0, y0 + 1) * (1 - tx) + coverage(glyph, x0 + 1, y0 + 1) * tx;
        const opacity = Math.round(a * (1 - ty) + b * ty);
        if (opacity) pixels[row + x] = opacity + 1;
      }
    }
  }
  return chars.some(glyph => glyph.emoji);
}

export async function createPng(options) {
  const width = options.width * options.scale;
  const height = options.height * options.scale;
  const radius = options.radius * options.scale;
  const stride = width + 1;
  // Indexed palette: transparent, background, and 15 text-coverage levels.
  const pixels = new Uint8Array(height * stride);
  pixels.fill(1);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    pixels[row] = 0; // PNG scanline: no filter
    const distance = Math.min(y + 0.5, height - y - 0.5);
    if (distance < radius) {
      const dy = radius - distance;
      const inset = Math.max(0, Math.ceil(radius - Math.sqrt(radius * radius - dy * dy) - 0.5));
      pixels.fill(0, row + 1, row + inset + 1);
      pixels.fill(0, row + width - inset + 1, row + stride);
    }
  }
  const hasEmoji = options.width >= 55 && options.height >= 25 && options.text && options.foreground.opacity > 0
    && await drawText(pixels, stride, width, height, options);
  const bg = rgb(options.background.hex);
  const fg = rgb(options.foreground.hex);
  const ba = options.background.opacity;
  const palette = [0, 0, 0, ...bg];
  const alpha = [0, Math.round(ba * 255)];
  for (let level = 1; level <= 15; level++) {
    const fa = options.foreground.opacity * level / 15;
    const outAlpha = fa + ba * (1 - fa);
    palette.push(...fg.map((value, i) => outAlpha === 0 ? 0 : Math.round((value * fa + bg[i] * ba * (1 - fa)) / outAlpha)));
    alpha.push(Math.round(outAlpha * 255));
  }
  if (hasEmoji) {
    for (const factor of [1, 0.5]) {
      const fa = options.foreground.opacity * factor;
      const outAlpha = fa + ba * (1 - fa);
      for (let i = 0; i < EMOJI_COLORS; i++) {
        palette.push(...bg.map((value, j) => outAlpha === 0 ? 0 : Math.round(
          (EMOJI_PALETTE[i * 3 + j] * fa + value * ba * (1 - fa)) / outAlpha)));
        alpha.push(Math.round(outAlpha * 255));
      }
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8; // indexed PNG, one byte per pixel
  header[9] = 3;
  const compressed = new Uint8Array(await new Response(
    new Blob([pixels]).stream().pipeThrough(new CompressionStream("deflate"))
  ).arrayBuffer());
  return new Blob([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("PLTE", Uint8Array.from(palette)),
    pngChunk("tRNS", Uint8Array.from(alpha)),
    pngChunk("IDAT", compressed),
    pngChunk("IEND"),
  ], { type: "image/png" });
}
