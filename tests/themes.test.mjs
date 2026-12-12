import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  for (const name of ["theme.json", "index.html", "style.css"])
    assert.deepEqual(Buffer.from(files[name]), readFileSync("themes/pixel/" + name));
  const theme = await parseTheme(example);
  assert.equal(theme.dock, false);
  assert.match(theme.css, /grid-template-columns: repeat\(6,/);
  const system = await parseTheme(template(html.replace(/<nav[^]*?<\/nav>/, "<ls-dock></ls-dock>")));
  assert.equal(system.dock, true);
  await assert.rejects(parseTheme(template(html.replace(/<nav[^]*?<\/nav>/, ""))), /settings/);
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
