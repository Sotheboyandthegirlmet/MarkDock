import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { IDBFactory } from "fake-indexeddb";
import { strToU8, unzipSync, zipSync } from "fflate";
import { JSDOM } from "jsdom";
import { restoreTheme } from "../app/themes/template.ts";
import { startupScript } from "../app/themes/startup.ts";

global.document = new JSDOM("").window.document;
const require = createRequire(import.meta.url);
process.env.MARKDOCK_THEME_CSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
process.env.MARKDOCK_THEME_COMPILER = "test-compiler";
process.env.MARKDOCK_PIXEL_VERSION = "test-pixel";
process.env.MARKDOCK_PINE_LAKE_VERSION = "test-lake";
const { discardPackage, loadTheme, savePackage } = await import("../app/themes/cache.ts");
const { addLocal, listLocal, localSource, readItem, removeLocal, selectLocal } = await import("../app/themes/library.ts");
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
  assert.deepEqual(warm.theme.tokens, preview.theme.tokens);
  assert.deepEqual(warm.theme.startup, preview.theme.startup);
  assert.equal(warm.theme.systemCSS, preview.theme.systemCSS);
  assert.match(warm.theme.systemCSS, /@font-face/);
  assert.equal(warm.theme.tokens.dark.surface, "#17182d");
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
    (entry) => { entry.compiled.tokens.dark.surface = "#ffffff"; },
    (entry) => { entry.compiled.startup.periods.night.image = "assets/morning.png"; },
    (entry) => { entry.compiled.system.dialog.width = "320px"; },
    (entry) => { entry.compiled.sources.toast = "损坏"; },
    (entry) => { entry.compiled.assets["assets/pack.png"] = "损坏"; },
    (entry) => { delete entry.compiled; },
  ]) {
    await editEntry(key, change);
    const rebuilt = await loadTheme(key);
    assert.equal(rebuilt.cached, false);
    assert.equal(rebuilt.theme.css, preview.theme.css);
    assert.equal((await loadTheme(key)).cached, true);
  }
  assert.throws(() => restoreTheme({ ...preview.theme, html: "<script></script>" }), /不支持的标签/);
  assert.throws(() => restoreTheme({ ...preview.theme, tokens: { shadow: "url(test)" } }), /tokens.shadow/);
  assert.throws(() => restoreTheme({ ...preview.theme, startup: { image: "https://example.org/sky.png" } }), /startup.image/);
  assert.throws(() => restoreTheme({ ...preview.theme, system: { dialog: { image: "https://example.org" } } }), /system.dialog.image/);
  assert.equal(restoreTheme({ ...preview.theme, systemCSS: "body{display:none}" }).systemCSS, preview.theme.systemCSS);
  assert.throws(() => restoreTheme({ ...preview.theme, sources: { toast: "<script></script>" } }), /不支持的标签/);
  await editEntry(key, (entry) => { entry.bytes[0] ^= 1; });
  await assert.rejects(loadTheme(key), /重新导入/);
});

test("v3 脚本只取自原 ZIP，编译缓存不能添加或替换脚本", async () => {
  const files = unzipSync(zip);
  const source = 'console.log("original")';
  files["theme.json"] = strToU8(JSON.stringify({ name: "缓存", apiVersion: 3, script: { entry: "theme.js" } }));
  files["theme.js"] = strToU8(source);
  const result = await loadTheme(new File([zipSync(files)], "v3.zip"));
  const key = await savePackage(result);
  await editEntry(key, (entry) => {
    assert.equal(entry.compiled.script, undefined);
    entry.compiled.script = "throw 1";
    entry.compiled.permissions = ["bookmarks", "storage"];
    entry.compiled.storageId = "fake";
  });
  const warm = await loadTheme(key);
  assert.equal(warm.cached, true);
  assert.equal(warm.theme.script, source);
  assert.deepEqual(warm.theme.permissions, []);
  assert.equal(warm.theme.storageId, undefined);
  assert.equal(restoreTheme({ ...warm.theme, script: "throw 1" }).script, undefined);
  assert.throws(() => restoreTheme({ ...warm.theme, apiVersion: 4 }), /apiVersion/);
  const legacy = await savePackage(await loadTheme(file));
  await editEntry(legacy, (entry) => { entry.compiled.script = "throw 1"; });
  assert.equal((await loadTheme(legacy)).theme.script, undefined);
});

test("命中缓存也从原始 ZIP 恢复设置和模块，忽略编译对象中的替换内容", async () => {
  const files = unzipSync(zip);
  const settings = [{ key: "stars", label: "星光", type: "switch", default: true }];
  files["theme.json"] = strToU8(JSON.stringify({ name: "模块缓存", apiVersion: 3, settings, script: { entry: "theme.js" } }));
  files["theme.js"] = strToU8("import './scripts/init.js'");
  files["scripts/init.js"] = strToU8("console.log('ok')");
  const result = await loadTheme(new File([zipSync(files)], "modules.zip"));
  const key = await savePackage(result);
  await editEntry(key, ({ compiled }) => {
    assert.equal(compiled.modules, undefined);
    assert.equal(compiled.settings, undefined);
    compiled.modules = { "scripts/init.js": "throw 1" };
    compiled.settings = [];
  });
  const warm = await loadTheme(key);
  assert.equal(warm.cached, true);
  assert.deepEqual(warm.theme.settings, settings);
  assert.equal(warm.theme.storageId, result.theme.storageId);
  assert.equal(warm.theme.modules["scripts/init.js"], "console.log('ok')");
});

test("缓存恢复时重新绑定图片和媒体，损坏的媒体从 ZIP 重建", async () => {
  const files = unzipSync(zip);
  const video = "assets/sky.mp4";
  const source = new TextDecoder().decode(files["index.html"]) + '<video src="assets/sky.mp4" controls></video>';
  const bytes = zipSync({ ...files, "index.html": strToU8(source), [video]: strToU8("sample") });
  const key = await savePackage(await loadTheme(new File([bytes], "video.zip")));
  const { cached, theme } = await loadTheme(key);
  assert.equal(cached, true);
  assert.equal(theme.props.get(theme.root.querySelector("video")).src, video);
  assert.equal(theme.props.get(theme.root.querySelector(".pack")).src, theme.assets["assets/pack.png"]);
  await editEntry(key, (entry) => { entry.compiled.assets[video][0] ^= 1; });
  const result = await loadTheme(key);
  assert.equal(result.cached, false);
  assert.deepEqual(result.theme.assets[video], strToU8("sample"));
});

test("内置包命中免下载，只有内置资源版本变化才重新下载", async (t) => {
  const fetch = t.mock.method(global, "fetch", async () => new Response(zip));
  assert.equal((await loadTheme("pixel")).cached, false);
  assert.equal((await loadTheme("pixel")).cached, true);
  await editEntry("pixel", (entry) => { entry.compiler = "old"; });
  assert.equal((await loadTheme("pixel")).cached, false);
  assert.equal(fetch.mock.callCount(), 1);
  await editEntry("pixel", (entry) => { entry.builtinVersion = "previous"; });
  assert.equal((await loadTheme("pixel")).cached, false);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(fetch.mock.calls[1].arguments[0], "/themes/pixel.zip?v=test-pixel");
});

test("松湖物语与像素背包独立缓存，升级松湖时不影响旧版背包缓存", async t => {
  const pine = readFileSync("public/themes/pine-lake.zip");
  const fetch = t.mock.method(global, "fetch", async url => new Response(url.includes("pine-lake") ? pine : zip));
  await loadTheme("pixel");
  await editEntry("pixel", entry => {
    entry.pixelVersion = entry.builtinVersion;
    delete entry.builtinVersion;
  });
  const first = await loadTheme("pine-lake");
  assert.equal(first.key, "pine-lake");
  assert.equal(first.cached, false);
  const warm = await loadTheme("pine-lake");
  assert.equal(warm.cached, true);
  assert.equal(warm.theme.name, "松湖物语");
  assert.ok(warm.theme.modules["scripts/cabin.js"]);
  assert.deepEqual(warm.theme.settings, first.theme.settings);
  assert.equal(warm.theme.storageId, first.theme.storageId);
  await editEntry("pine-lake", entry => { entry.builtinVersion = "previous"; });
  assert.equal((await loadTheme("pine-lake")).cached, false);
  assert.equal((await loadTheme("pixel")).cached, true);
  assert.deepEqual(fetch.mock.calls.map(call => call.arguments[0]), [
    "/themes/pixel.zip?v=test-pixel", "/themes/pine-lake.zip?v=test-lake", "/themes/pine-lake.zip?v=test-lake",
  ]);
});

test("首屏提前读取当前包，恢复复用同一笔读取，换包时忽略旧数据", async t => {
  const key = await savePackage(await loadTheme(file));
  const { window } = new JSDOM("", { url: "https://test.local/", runScripts: "outside-only" });
  global.window = window;
  t.after(() => {
    delete global.window;
    window.close();
  });
  window.indexedDB = indexedDB;
  window.localStorage.setItem("markdock.activeTheme", "custom");
  window.localStorage.setItem("markdock.zip", key);
  const open = t.mock.method(indexedDB, "open");
  const { signal } = new AbortController();
  window.eval(startupScript);
  assert.equal(open.mock.callCount(), 1);
  assert.equal(window.__markdockRead.key, key);
  const controller = new AbortController();
  const cancelled = loadTheme(key, controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  assert.equal(window.__markdockRead.key, key);
  assert.equal((await loadTheme(key, signal)).cached, true);
  assert.equal(open.mock.callCount(), 1);
  assert.equal(window.__markdockRead, undefined);
  window.eval(startupScript);
  await assert.rejects(loadTheme("idb:1:2", signal), /重新导入/);
  assert.equal(open.mock.callCount(), 3);
  assert.equal(window.__markdockRead, undefined);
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

test("旧版单包进入本机列表，切换不删除上一份，重复导入去重，移除只影响选中条目", async t => {
  const dom = new JSDOM("", { url: "http://localhost/" });
  global.localStorage = dom.window.localStorage;
  t.after(() => { delete global.localStorage; dom.window.close(); });
  const previous = await loadTheme(file);
  const checksum = zip.reduce((value, byte) => Math.imul(value ^ byte, 16777619), 2166136261) >>> 0;
  const oldKey = "idb:" + zip.length + ":" + checksum;
  assert.match(previous.key, /^idb:[0-9a-f]{64}$/);
  await savePackage({ ...previous, key: oldKey });
  localStorage.setItem("markdock.zip", oldKey);
  const [old] = await listLocal(oldKey);
  assert.equal(old.name, "像素背包");
  const other = await loadTheme(new File([readFileSync("public/themes/linear.zip")], "second.zip"));
  const second = await addLocal(other);
  selectLocal(second);
  await addLocal(other);
  assert.equal((await listLocal(localStorage.getItem("markdock.zip"))).length, 2);
  assert.equal((await readItem(old)).theme.name, old.name);
  assert.throws(() => removeLocal(second), /切换/);
  selectLocal(old);
  removeLocal(second);
  assert.deepEqual(await listLocal(oldKey), [old]);
  assert.equal((await loadTheme(oldKey)).cached, true);
  global.indexedDB = undefined;
  const fallback = await addLocal(other);
  selectLocal(fallback);
  const key = localStorage.getItem("markdock.zip");
  assert.ok(key.startsWith("local:"));
  assert.equal((await loadTheme(localSource(key))).theme.name, other.theme.name);
  assert.equal((await listLocal(key)).length, 2);
});

test("超过 1 MiB 的视频主题可缓存恢复，禁用 IndexedDB 时不写入大体积 Base64", async () => {
  const files = unzipSync(zip);
  const source = new TextDecoder().decode(files["index.html"]) + '<video src="assets/movie.webm" controls></video>';
  const bytes = zipSync({
    ...files, "index.html": strToU8(source), "assets/movie.webm": new Uint8Array(1024 * 1024),
  }, { level: 0 });
  const result = await loadTheme(new File([bytes], "large.zip"));
  const key = await savePackage(result);
  const saved = await loadTheme(key);
  assert.equal(saved.cached, true);
  assert.equal(saved.theme.assets["assets/movie.webm"].length, 1024 * 1024);
  global.indexedDB = undefined;
  await assert.rejects(savePackage(result), /IndexedDB/);
});
