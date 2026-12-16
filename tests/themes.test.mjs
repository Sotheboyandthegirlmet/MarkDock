import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { JSDOM } from "jsdom";
import { parseTheme, maxZip } from "../app/themes/parse.ts";

global.document = new JSDOM("").window.document;
const require = createRequire(import.meta.url);
process.env.MARKDOCK_THEME_CSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
const example = readFileSync("public/themes/pixel.zip");
const files = unzipSync(example);
const html = new TextDecoder().decode(files["index.html"]);
const pack = (updates) => zipSync({ ...files, ...updates });
const template = (content) => pack({ "index.html": strToU8(content) });

test("像素主题示例与源码一致，支持本地 Tailwind 和可选系统导航", async () => {
  const assets = readdirSync("themes/pixel/assets").map((file) => "assets/" + file);
  for (const name of ["theme.json", "index.html", "style.css", ...assets])
    assert.deepEqual(Buffer.from(files[name]), readFileSync("themes/pixel/" + name));
  const theme = await parseTheme(example);
  assert.equal(theme.dock, true);
  assert.equal(theme.pixelChrome, true);
  assert.match(theme.css, /grid-template-columns: repeat\(4,/);
  assert.match(theme.css, /data:image\/png;base64,/);
  assert.match(theme.css, /data:font\/woff2;base64,/);
  const custom = html.replace("<ls-dock></ls-dock>", '<ls-action name="settings">外观</ls-action>');
  assert.equal((await parseTheme(template(custom))).dock, false);
  await assert.rejects(parseTheme(template(html.replace("<ls-dock></ls-dock>", ""))), /settings/);
});
test("仅允许预设的像素系统样式，旧主题和未知样式保留默认外观", async () => {
  for (const chrome of [undefined, "other", ["pixel"]]) {
    const meta = strToU8(JSON.stringify({ name: "像素背包", apiVersion: 1, chrome }));
    const theme = await parseTheme(pack({ "theme.json": meta }));
    assert.equal(theme.pixelChrome, false);
  }
});
test("拒绝脚本、事件、任意链接、未知动作和越界文件", async () => {
  for (const part of [
    "<script></script>",
    '<div onclick="x"></div>',
    '<a href="/">x</a>',
    "<iframe></iframe>",
    "<svg></svg>",
    "<form></form>",
    '<ls-action name="delete"></ls-action>',
    "<ls-groups></ls-groups>",
  ])
    await assert.rejects(parseTheme(template(html + part)));
  for (const name of ["assets/a.js", "../theme.json", "assets/a.svg"])
    await assert.rejects(parseTheme(pack({ [name]: strToU8("") })), /不支持的文件/);
  for (const css of ['@import "other.css";', "body{background:url(https://example.org/p.png)}"])
    await assert.rejects(parseTheme(pack({ "style.css": strToU8(css) })));
  await assert.rejects(parseTheme(new Uint8Array(maxZip + 1)), /1 MiB/);
  await assert.rejects(parseTheme(pack({ "assets/large.png": new Uint8Array(3 * maxZip) })), /3 MiB/);
});
