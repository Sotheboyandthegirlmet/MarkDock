import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { IDBFactory } from "fake-indexeddb";
import { strToU8, unzipSync, zipSync } from "fflate";
import { JSDOM } from "jsdom";
import { restoreTheme } from "../app/themes/template.ts";

global.document = new JSDOM("").window.document;
const require = createRequire(import.meta.url);
process.env.MARKDOCK_THEME_CSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
process.env.MARKDOCK_THEME_COMPILER = "test-compiler";
process.env.MARKDOCK_PIXEL_VERSION = "test-pixel";
const { discardPackage, loadTheme, savePackage } = await import("../app/themes/cache.ts");
const zip = readFileSync("public/themes/pixel.zip");
const file = new File([zip], "theme.zip");
test.beforeEach(() => {
  global.indexedDB = new IDBFactory();
});

function editEntry(key, change) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("markdock.themes");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("packages", "readwrite");
      const store = tx.objectStore("packages");
      const read = store.get(key);
      read.onsuccess = () => {
        const entry = read.result;
        change(entry);
        store.put(entry, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

test("预览不落盘，应用后复用 CSS、图片和字体，同名新包按内容区分", async () => {
  const preview = await loadTheme(file);
  assert.equal(preview.cached, false);
  await assert.rejects(loadTheme(preview.key), /重新导入/);
  const key = await savePackage(preview);
  assert.match(key, /^idb:/);
  const warm = await loadTheme(key);
  assert.equal(warm.cached, true);
  assert.notEqual(warm.theme.root, preview.theme.root);
  assert.equal(warm.theme.dock, preview.theme.dock);
  assert.equal(warm.theme.apiVersion, 2);
  assert.equal(warm.theme.dockClass, preview.theme.dockClass);
  assert.notEqual(warm.theme.components.dock, preview.theme.components.dock);
  assert.equal(warm.theme.components.toast.textContent, preview.theme.components.toast.textContent);
  assert.equal(warm.theme.css, preview.theme.css);
  assert.match(warm.theme.css, /data:image\/png;base64,/);
  assert.match(warm.theme.css, /data:font\/woff2;base64,/);
  assert.equal((await loadTheme(file)).cached, true);
  const changed = zipSync({ ...unzipSync(zip), "style.css": strToU8("body{color:red}") });
  const other = await loadTheme(new File([changed], file.name));
  assert.notEqual(other.key, key);
  assert.equal(other.cached, false);
  assert.equal((await loadTheme(key)).cached, true);
  discardPackage(key);
  await assert.rejects(loadTheme(key), /重新导入/);
});

test("编译器更新或缓存损坏时从原包重建，缓存模板仍受白名单约束", async () => {
  const preview = await loadTheme(file);
  const key = await savePackage(preview);
  for (const change of [
    (entry) => { entry.compiler = "old"; },
    (entry) => { entry.compiled.css = "body{}"; },
    (entry) => { entry.compiled.sources.toast = "损坏"; },
    (entry) => { delete entry.compiled; },
  ]) {
    await editEntry(key, change);
    const rebuilt = await loadTheme(key);
    assert.equal(rebuilt.cached, false);
    assert.equal(rebuilt.theme.css, preview.theme.css);
    assert.equal((await loadTheme(key)).cached, true);
  }
  assert.throws(() => restoreTheme({ ...preview.theme, html: "<script></script>" }), /不支持的标签/);
  assert.throws(() => restoreTheme({ ...preview.theme, sources: { toast: "<script></script>" } }), /不支持的标签/);
  await editEntry(key, (entry) => { entry.bytes[0] ^= 1; });
  await assert.rejects(loadTheme(key), /重新导入/);
});

test("内置包命中免下载，只有内置资源版本变化才重新下载", async (t) => {
  const fetch = t.mock.method(global, "fetch", async () => new Response(zip));
  assert.equal((await loadTheme("pixel")).cached, false);
  assert.equal((await loadTheme("pixel")).cached, true);
  await editEntry("pixel", (entry) => { entry.compiler = "old"; });
  assert.equal((await loadTheme("pixel")).cached, false);
  assert.equal(fetch.mock.callCount(), 1);
  await editEntry("pixel", (entry) => { entry.pixelVersion = "previous"; });
  assert.equal((await loadTheme("pixel")).cached, false);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[1].arguments[0], "/themes/pixel.zip?v=test-pixel");
});

test("IndexedDB 不可用时仍可通过旧版 Base64 保存、读取和迁移", async () => {
  global.indexedDB = undefined;
  const source = await savePackage(await loadTheme(file));
  assert.equal(source, zip.toString("base64"));
  const legacy = await loadTheme(source);
  assert.equal(legacy.theme.name, "像素背包");
  global.indexedDB = new IDBFactory();
  const key = await savePackage(legacy);
  assert.equal((await loadTheme(key)).cached, true);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadTheme(key, controller.signal), { name: "AbortError" });
});
