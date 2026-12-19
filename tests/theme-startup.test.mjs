import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { zipSync, strToU8 } from "fflate";
import { unpack } from "../app/themes/parse.ts";
import { maxStartupBytes, parseStartup, startupImage } from "../app/themes/startupConfig.ts";
import { clearPrivateStartup, finishThemeStartup, savePrivateStartup, saveStartup, startupKey, startupScript } from "../app/themes/startup.ts";

const key = "idb:123:456";
const poster = "assets/sky.png";
const day = readFileSync("themes/pixel/assets/afternoon.png");
const night = readFileSync("themes/pixel/assets/night.png");
const config = {
  background: "#526bea", image: poster, backgroundSize: "contain", backgroundPosition: [10, 20],
  skeleton: { panel: "#123456", card: "#677789" }, transition: { duration: 210 },
  periods: { evening: { image: "assets/dusk.png", gradient: ["#776622", "#667744"] } },
  dark: { background: "#012345", skeleton: { card: "#334466" },
    periods: { evening: { image: poster, brightness: 65, saturation: 80 } } },
  narrow: { backgroundSize: "height", backgroundPosition: [15, 90] },
};
function theme(startup = config, apiVersion = 2) {
  return unpack(zipSync({
    "theme.json": strToU8(JSON.stringify({ name: "日落", apiVersion, startup })),
    "index.html": strToU8(""), "style.css": strToU8(""),
    [poster]: day, "assets/dusk.png": night,
  }));
}
function browser(t, { dark = false, width = 1400, hour = 18 } = {}) {
  const { window: w } = new JSDOM("", { url: "https://example.test/", runScripts: "outside-only" });
  t.after(() => w.close());
  const root = w.document.documentElement;
  const store = w.localStorage;
  store.setItem("markdock.activeTheme", "custom");
  store.setItem("markdock.zip", key);
  store.setItem("markdock", JSON.stringify({ dark }));
  w.innerWidth = width;
  w.Date.prototype.getHours = () => hour;
  return { w, root, store, boot: () => w.eval(startupScript),
    get: prop => root.style.getPropertyValue("--startup-" + prop) };
}

test("文档示例可以直接选用包内图片，导入的像素背包与内置版本共享启动样式", t => {
  const docs = readFileSync("docs/THEME.md", "utf8");
  const sample = JSON.parse(docs.split("## 启动画面")[1].match(/```json\s+([\s\S]*?)```/)[1]);
  const pkg = unpack(readFileSync("public/themes/pixel.zip"));
  assert.deepEqual(parseStartup(sample.startup, sample.apiVersion, pkg.assets), sample.startup);
  for (const hour of [8, 13, 19, 23]) {
    const options = { hour, dark: hour > 12, width: hour > 17 ? 390 : 1280 };
    const custom = browser(t, options);
    const builtin = browser(t, options);
    builtin.store.setItem("markdock.activeTheme", "pixel");
    saveStartup(key, pkg.startup, pkg.assets, custom.store);
    custom.boot();
    builtin.boot();
    const period = builtin.root.dataset.scene;
    const path = pkg.startup.periods[period].image;
    assert.equal(custom.get("image"), 'url("' + pkg.assets[path] + '")');
    for (const prop of ["gradient", "panel", "card", "size", "position", "filter", "duration", "rendering"]) {
      assert.equal(custom.get(prop), builtin.get(prop), period + " " + prop);
    }
  }
});

test("松湖物语首屏使用内置配色，忽略上次导入的启动画面并支持安全模式", t => {
  const { w, root, store, boot, get } = browser(t);
  const { startup } = unpack(readFileSync("public/themes/pine-lake.zip"));
  saveStartup(key, config, theme().assets, store);
  store.setItem("markdock.activeTheme", "pine-lake");
  boot();
  assert.equal(root.dataset.themeCover, "pine-lake");
  assert.equal(root.style.getPropertyValue("--theme-background"), startup.background);
  assert.equal(get("image"), "");
  assert.equal(get("panel"), startup.skeleton.panel);
  assert.equal(get("duration"), startup.transition.duration + "ms");
  finishThemeStartup(root);
  w.history.replaceState(null, "", "/?safe=1");
  boot();
  assert.equal(root.dataset.themeCover, undefined);
});

test("独立 v2 包按时段、深色、窄屏逐层覆盖，复用相同封面并保留未覆盖的配色", t => {
  const pkg = theme();
  for (const dark of [false, true]) {
    const { w, root, store, boot, get } = browser(t, { dark, width: dark ? 390 : 1400 });
    saveStartup(key, pkg.startup, pkg.assets, store);
    const saved = JSON.parse(store.getItem(startupKey));
    assert.equal(Object.keys(saved.images).length, 2);
    boot();
    assert.equal(root.dataset.scene, "evening");
    assert.equal(root.style.getPropertyValue("--theme-background"), dark ? "#012345" : "#526bea");
    const expected = pkg.assets[dark ? poster : "assets/dusk.png"];
    assert.equal(get("image"), 'url("' + expected + '")');
    assert.equal(get("size"), dark ? "auto 100%" : "contain");
    assert.equal(get("position"), dark ? "15% 90%" : "10% 20%");
    assert.equal(get("filter"), dark ? "brightness(65%) saturate(80%)" : "");
    assert.equal(get("gradient"), "linear-gradient(#776622,#667744)");
    assert.equal(get("panel"), "#123456");
    assert.equal(get("card"), dark ? "#334466" : "#677789");
    assert.equal(get("duration"), "210ms");
    w.matchMedia = () => ({ matches: true });
    w.requestAnimationFrame = fn => fn();
    let done;
    w.setTimeout = (fn, ms) => { assert.ok(ms >= 210); done = fn; };
    finishThemeStartup(root, true);
    assert.equal(root.dataset.themeLoading, undefined);
    assert.ok(get("image"));
    done();
    assert.equal(root.style.length, 0);
    assert.equal(root.dataset.themeCover, undefined);
  }
});

test("旧版、未指定样式、零时长和跨包缓存分别回到兼容路径", t => {
  assert.equal(theme(config, 1).startup, undefined);
  assert.equal(theme({ background: "bad" }).background, undefined);
  const { w, root, store, boot, get } = browser(t);
  const pkg = theme({ ...config, transition: { duration: 0 } });
  saveStartup(key, pkg.startup, pkg.assets, store);
  store.setItem("markdock.zip", "idb:888:999");
  boot();
  assert.equal(get("image"), "");
  finishThemeStartup(root);
  store.setItem("markdock.zip", key);
  boot();
  assert.equal(get("duration"), "0ms");
  w.matchMedia = () => ({ matches: true });
  finishThemeStartup(root, true);
  assert.equal(root.style.length, 0);
  saveStartup(key, undefined, {}, store);
  assert.equal(store.getItem(startupKey), null);
});

test("启动配置拒绝无效路径、图片、样式和越界值，限制去重后的图片总量", () => {
  const { assets } = theme();
  for (const bad of [
    { image: "https://example.test/a.png" }, { image: "assets/../foo.png" }, { image: "assets/sky.svg" },
    { image: "assets/unknown.webp" }, { image: "assets/a.mp4" }, { image: "assets/t.woff2" },
    { backgroundSize: "100% auto" }, { backgroundPosition: [42, 170] }, { image: ["assets/sky.png"] },
    { skeleton: { panel: "transparent" } }, { skeleton: { label: "#123456" } },
    { dark: { dark: {} } }, { periods: { noon: {} } }, { periods: { morning: null } },
    { gradient: ["#222222", "var(--test)"] }, { narrow: { brightness: -1 } }, { pixelated: "true" },
    { transition: { duration: 301 } }, { transition: { duration: "200ms" } }, { transition: { duration: 1.5 } },
  ]) assert.throws(() => parseStartup(bad, 2, assets), /startup|资源|图片/);
  const data = "data:image/png;base64," + Buffer.alloc(maxStartupBytes).toString("base64");
  const large = { ...assets, [poster]: data };
  assert.doesNotThrow(() => parseStartup({ image: poster, dark: { image: poster } }, 2, large));
  assert.throws(() => parseStartup(config, 2, large), /256 KiB/);
  assert.equal(startupImage.test('data:image/png;base64,ABC")'), false);
});

test("启动缓存写入空间不足时保留配色与动效，损坏数据不会带入宿主页", t => {
  const { store, get, boot, root } = browser(t);
  const pkg = theme();
  saveStartup(key, pkg.startup, pkg.assets, {
    getItem: () => null,
    setItem(k, data) {
      if (data.length > 1000) throw new Error("quota");
      store.setItem(k, data);
    },
  });
  boot();
  assert.equal(get("image"), "");
  assert.equal(get("panel"), "#123456");
  finishThemeStartup(root);
  store.setItem(startupKey, JSON.stringify({ key, config: {
    image: poster, backgroundSize: "constructor", backgroundPosition: ["calc(50%)", 3],
    skeleton: { card: "red" }, transition: { duration: 10000 }, gradient: ["red", "green"],
  }, images: { [poster]: "https://example.test/a.png" } }));
  boot();
  for (const name of ["image", "size", "position", "card", "duration", "gradient"]) assert.equal(get(name), "");
  assert.equal(root.dataset.themeLoading, "pending");
});

test("私有封面只在登录且选中同一包时使用，退出和安全模式均不会带出私有图片", t => {
  const { w, store, root, boot, get } = browser(t);
  const id = "a".repeat(64);
  const script = w.document.createElement("script");
  Object.defineProperty(w.document, "currentScript", { value: script });
  store.setItem("markdock.privateTheme", id);
  saveStartup(key, { background: "#ddaaff" }, {}, store);
  savePrivateStartup("private:" + id, theme(), w.document.body, w);
  assert.equal(JSON.parse(store.getItem(startupKey)).key, key);
  const background = () => root.style.getPropertyValue("--theme-background");
  boot();
  assert.equal(background(), "#ddaaff");
  assert.equal(get("image"), "");
  finishThemeStartup(root);
  script.dataset.admin = "true";
  boot();
  assert.equal(root.dataset.themeCover, "private");
  assert.equal(background(), config.background);
  assert.match(get("image"), /^url\("data:image\/png;base64,/);
  assert.equal(w.__markdockRead, undefined);
  finishThemeStartup(root);
  // A fresh tab shares the selected ID and color, but no private image bytes.
  w.sessionStorage.clear();
  boot();
  assert.equal(get("image"), "");
  assert.equal(background(), config.background);
  finishThemeStartup(root);
  savePrivateStartup("private:" + id, theme(), w.document.body, w);
  store.setItem("markdock.privateTheme", "b".repeat(64));
  boot();
  assert.equal(get("image"), "");
  assert.equal(background(), "");
  finishThemeStartup(root);
  store.setItem("markdock.privateTheme", id);
  w.history.replaceState(null, "", "/?safe=1");
  boot();
  assert.equal(root.dataset.themeCover, undefined);
  clearPrivateStartup(w);
  assert.equal(w.sessionStorage.getItem(startupKey), null);
  assert.equal(store.getItem("markdock.privateBackground"), null);
  assert.equal(JSON.parse(store.getItem(startupKey)).key, key);
});

test("无 IndexedDB 的本机条目按所选编号恢复封面，不预读数据库", t => {
  const { w, store, boot, get } = browser(t);
  const ref = "local:" + "c".repeat(64);
  const pkg = theme();
  let reads = 0;
  w.indexedDB = { open() { reads++; } };
  store.setItem("markdock.zip", ref);
  saveStartup(ref, pkg.startup, pkg.assets, store);
  boot();
  assert.match(get("image"), /^url\("data:image\/png;base64,/);
  assert.equal(w.__markdockRead, undefined);
  assert.equal(reads, 0);
});
