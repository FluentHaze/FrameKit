import assert from "node:assert/strict";
import test from "node:test";
import { inflateSync } from "node:zlib";
import app from "../worker/index.js";
const request = (path, method) => app.fetch(new Request("https://example.test" + path, { method }));
async function decode(path) {
  const result = await request(path);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("content-type"), "image/png");
  const bytes = Buffer.from(await result.arrayBuffer());
  assert.equal(bytes.subarray(0,8).toString("hex"), "89504e470d0a1a0a");
  const chunks = new Map();
  for (let i = 8; i < bytes.length;) {
    const len = bytes.readUInt32BE(i);
    const kind = bytes.toString("ascii",i+4,i+8);
    const data = bytes.subarray(i+8,i+8+len);
    let crc = 0xffffffff;
    for (const value of bytes.subarray(i+4,i+8+len)) {
      crc ^= value;
      for (let j=0;j<8;j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    assert.equal((crc ^ 0xffffffff) >>> 0, bytes.readUInt32BE(i+8+len));
    chunks.set(kind,data);
    i += len + 12;
  }
  assert.equal(chunks.get("IHDR")[9],3);
  const width = chunks.get("IHDR").readUInt32BE(0);
  const height = chunks.get("IHDR").readUInt32BE(4);
  const pixels = inflateSync(chunks.get("IDAT"));
  assert.equal(pixels.length,(width+1)*height);
  return { width,height,pixels,alpha:[...chunks.get("tRNS")],palette:[...chunks.get("PLTE")] };
}
test("explicit PNG and legacy URL return real, equivalent PNG files", async () => {
  const png = await decode("/160x90/DBE4F1/364F75.png?text=Hello");
  assert.deepEqual(png,await decode("/160x90/DBE4F1/364F75/?text=Hello"));
  assert.equal(png.width,160);
  assert.equal(png.height,90);
  assert(png.pixels.includes(16));
  assert(png.pixels.some(value => value > 1 && value < 16));
});
test("retina and custom Chinese characters rasterize, preserving rounded transparency", async () => {
  const first = await decode("/100x50/abc,0/234.png?retina=1&radius=16&text=中文");
  const other = await decode("/100x50/abc,0/234.png?retina=1&radius=16&text=示例");
  assert.equal(first.width,200);
  assert.equal(first.height,100);
  assert.equal(first.alpha[0],0);
  assert.equal(first.alpha[1],0);
  assert.equal(first.alpha.at(-1),255);
  assert.equal(first.pixels[1],0);
  assert(first.pixels.includes(16));
  assert(first.pixels.some(value => value > 1 && value < 16));
  assert.notDeepEqual(first.pixels,other.pixels);
});
test("typed emoji is rasterized in color alongside normal anti-aliased text", async () => {
  const emoji = await decode("/280x160/ffffff/17233b.png?text=" + encodeURIComponent("你好 😁 ❤️"));
  const normal = await decode("/280x160/ffffff/17233b.png?text=" + encodeURIComponent("你好"));
  assert(normal.pixels.every(p => p <= 16));
  const colorIndices = new Set(emoji.pixels.filter(p => p >= 17));
  assert(colorIndices.size > 8);
  assert([...colorIndices].some(i => {
    const [r,g,b] = emoji.palette.slice(i*3,i*3+3);
    return r > 200 && g > 120 && b < 130;
  }));
});
test("HEAD, bad inputs, and methods return intended status without rendering", async () => {
  const head = await request("/800x450.png","HEAD");
  assert.equal(head.headers.get("content-type"),"image/png");
  assert.equal((await head.arrayBuffer()).byteLength,0);
  assert.equal((await request("/4000x4000.png")).status,400);
  assert.equal((await request("/800x450.png?retina=2")).status,400);
  assert.equal((await request("/800x450/oops.png")).status,400);
  assert.equal((await request("/unknown")).status,404);
  assert.equal((await request("/","POST")).status,405);
});
test("website explains PNG and links to valid samples", async () => {
  const page = await (await request("/")).text();
  assert.match(page,/如何使用 FrameKit/);
  assert.match(page,/下载 PNG/);
  assert.match(page,/id="radius"[^>]+role="slider"/);
  assert.match(page,/id="retina"[^>]+role="switch"/);
  assert.doesNotMatch(page,/type="(?:range|checkbox)"/);
  for (const path of [...page.matchAll(/href="(\/\d[^"]+\.png[^"]*)"/g)].map(x=>x[1].replace(/&amp;/g,"&"))) {
    assert.equal((await request(path,"HEAD")).headers.get("content-type"),"image/png");
  }
});
