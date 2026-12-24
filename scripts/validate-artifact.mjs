import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const workerPath = resolve(projectRoot, "dist/server/index.js");
const manifestPath = resolve(projectRoot, "dist/.openai/hosting.json");

const pagesPath = resolve(projectRoot, "dist/pages/_worker.js");
const [source, manifest, pages] = await Promise.all([
  readFile(workerPath, "utf8"),
  readFile(manifestPath, "utf8"),
  readFile(pagesPath, "utf8"),
]);
JSON.parse(manifest);
assert.equal(pages, source, "Pages and Sites must contain the same Worker");

// A data URL forces ESM parsing even though the generated output has no package.json.
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const workerModule = await import(moduleUrl);
assert.equal(
  typeof workerModule.default?.fetch,
  "function",
  `${pathToFileURL(workerPath)} must export default.fetch`,
);

const homepage = await workerModule.default.fetch(new Request("https://example.test/"));
assert.equal(homepage.status, 200);
assert.match(await homepage.text(), /如何使用 FrameKit/);
const url = "https://example.test/800x450.png?retina=1&radius=24&text=" + encodeURIComponent("你好 😁");
const png = await workerModule.default.fetch(new Request(url));
assert.equal(png.status, 200);
assert.equal(png.headers.get("content-type"), "image/png");
const bytes = Buffer.from(await png.arrayBuffer());
assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
assert.equal(bytes.readUInt32BE(16), 1600);
assert.equal(bytes.readUInt32BE(20), 900);

console.log("Sites and Pages artifacts match; homepage and Retina PNG are valid");
