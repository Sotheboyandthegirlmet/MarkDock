import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { relative, join } from "node:path";
import { createRequire } from "node:module";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { JSDOM } from "jsdom";
import { parseTheme, unpack, maxZip } from "../app/themes/parse.ts";
import { maxPackage, maxMedia } from "../app/themes/assets.ts";
import { finishThemeStartup, saveThemeLayout, startupScript, startupTimeout } from "../app/themes/startup.ts";
import { localTime } from "../app/themes/dynamic.ts";

global.document = new JSDOM("").window.document;
const require = createRequire(import.meta.url);
process.env.MARKDOCK_THEME_CSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
const example = readFileSync("public/themes/pixel.zip");
const files = unzipSync(example);
const html = new TextDecoder().decode(files["index.html"]);
const legacyHtml = '<ls-search></ls-search><ls-groups><ls-category></ls-category><ls-bookmark>{{ name }}</ls-bookmark></ls-groups><ls-dock></ls-dock>';
const basic = Object.fromEntries(Object.entries(files).filter(([path]) => !/^(components|dialogs|states)\//.test(path)));
const pack = (updates) => zipSync({ ...basic, ...updates });
const template = (content) => pack({ "index.html": strToU8(content) });

test("启动背景只接受六位十六进制颜色，兼容未配置的 v1 包", () => {
  for (const background of ["#aB00ff", "#fff", ["#123456"], "url(assets/star.png)", undefined]) {
    const meta = { name: "测试", apiVersion: 1, startup: { background } };
    const theme = unpack(pack({ "theme.json": strToU8(JSON.stringify(meta)) }));
    assert.equal(theme.background, background === "#aB00ff" ? background : undefined);
  }
  const legacy = strToU8(JSON.stringify({ name: "旧版", apiVersion: 1 }));
  assert.equal(unpack(pack({ "theme.json": legacy })).background, undefined);
});

function boot(values, search = "", setup) {
  const { window } = new JSDOM("", { url: "https://test.local/" + search, runScripts: "outside-only" });
  for (const [key, value] of Object.entries(values)) window.localStorage.setItem(key, value);
  let expire;
  window.setTimeout = (callback) => {
    expire = callback;
  };
  setup?.(window);
  window.eval(startupScript);
  return { window, root: window.document.documentElement, expire };
}

test("Linear、未知主题和安全模式直接显示首页，旧像素主题与自定义主题提前设色", () => {
  const pixel = { "linkspace.activeTheme": "pixel" };
  for (const { root, expire } of [boot({}), boot({ "markdock.activeTheme": "unknown" }), boot(pixel, "?safe=1")]) {
    assert.equal(root.dataset.themeLoading, undefined);
    assert.equal(expire, undefined);
  }
  const custom = { "markdock.activeTheme": "custom", "markdock.themeBackground": "#306090" };
  for (const [values, expected] of [
    [pixel, unpack(example).background],
    [custom, "#306090"],
    [{ ...custom, "markdock.themeBackground": "url(bad)", markdock: '{"dark":true}' }, "#151619"],
  ]) {
    const { root } = boot(values);
    assert.equal(root.dataset.themeLoading, "pending");
    assert.equal(root.style.getPropertyValue("--theme-background"), expected);
  }
});

test("Linear 首帧读取深色偏好，安全模式不加载主题，像素场景与主题时钟一致", () => {
  const prefs = { linkspace: '{"dark":true}' };
  const { root } = boot(prefs);
  assert.equal(root.dataset.startDark, "");
  assert.equal(root.dataset.themeCover, undefined);
  const pixel = { ...prefs, "markdock.activeTheme": "pixel" };
  const safe = boot(pixel, "?safe=1");
  assert.equal(safe.root.dataset.startDark, "");
  assert.equal(safe.root.dataset.scene, undefined);
  assert.equal(safe.root.dataset.themeCover, undefined);
  for (const hour of [5, 6, 12, 18, 22]) {
    const { root } = boot(pixel, "", w => { w.Date.prototype.getHours = () => hour; });
    assert.equal(root.dataset.scene, localTime(new Date(2026, 0, 1, hour)).css["data-period"]);
    assert.equal(root.style.getPropertyValue("--startup-filter"), "brightness(66%) saturate(85%)");
  }
  assert.equal(boot({ markdock: "{bad" }).root.dataset.startDark, undefined);
});

test("轮廓只保存可见几何信息和纯色，校验主题、深浅、尺寸及内容，减少动态效果时立即清理", () => {
  const key = "idb:23:1234";
  const values = { "markdock.activeTheme": "custom", "markdock.zip": key };
  const { window } = boot({});
  const page = window.document.body;
  page.style.backgroundColor = "#284362";
  page.innerHTML = '<section class="ls-group"><button class="ls-open">https://private.invalid</button></section>';
  page.querySelector("button").getBoundingClientRect = () => ({ x: 10, y: 35, width: 120, height: 52 });
  page.querySelector("section").getBoundingClientRect = () => ({ x: 0, y: 2000, width: 600, height: 90 });
  saveThemeLayout(page, key, window);
  const stored = window.sessionStorage.getItem("markdock.startupLayout");
  assert.doesNotMatch(stored, /private|https/);
  const saved = JSON.parse(stored);
  assert.deepEqual(saved.boxes, [[10, 35, 120, 52, 1]]);
  const restore = overrides => boot(values, "", w => {
    w.sessionStorage.setItem("markdock.startupLayout", JSON.stringify({ ...saved, ...overrides }));
    w.matchMedia = () => ({ matches: false });
  }).root;
  for (const change of [{ width: 320 }, { height: 320 }, { dark: true }, { key: "pixel" },
    { boxes: [["url(bad)", 35, 120, 52, 1]] }]) {
    assert.equal(restore(change).style.getPropertyValue("--theme-panels"), "");
  }
  const root = restore({});
  assert.equal(root.style.getPropertyValue("--theme-background"), "#284362");
  assert.match(root.style.getPropertyValue("--theme-panels"), /10px 35px\/120px 52px/);
  finishThemeStartup(root, true);
  assert.equal(root.dataset.themeCover, undefined);
  assert.equal(root.style.getPropertyValue("--theme-panels"), "");
});

test("启动超时解除遮挡，正常挂载后不会误触发超时", () => {
  for (const ready of [false, true]) {
    const { window, root, expire } = boot({ "markdock.activeTheme": "pixel" });
    let timedOut = false;
    window.addEventListener(startupTimeout, () => {
      timedOut = true;
    });
    if (ready) {
      finishThemeStartup(root);
      assert.equal(root.style.getPropertyValue("--theme-background"), "");
    }
    expire();
    assert.equal(root.dataset.scene, undefined);
    assert.equal(root.dataset.themeCover, undefined);
    assert.equal(root.dataset.themeLoading, ready ? undefined : "timeout");
    assert.equal(timedOut, !ready);
  }
});

test("像素主题示例与源码一致，支持本地 Tailwind 和可选系统导航", async () => {
  const paths = readdirSync("themes/pixel", { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative("themes/pixel", join(entry.parentPath, entry.name)).replaceAll("\\", "/")).sort();
  assert.deepEqual(Object.keys(files).sort(), paths);
  for (const name of paths)
    assert.deepEqual(Buffer.from(files[name]), readFileSync("themes/pixel/" + name));
  const theme = await parseTheme(example);
  assert.equal(theme.dock, true);
  assert.equal(theme.apiVersion, 2);
  assert.equal(Object.keys(theme.components).length, 14);
  assert.ok(theme.layouts.bookmark && theme.layouts.settings && theme.layouts.preview);
  assert.equal(theme.components.dock.querySelectorAll("ls-action").length, 9);
  assert.equal(theme.pixelChrome, false);
  assert.match(theme.css, /\.ls-dock-icon/);
  assert.match(theme.css, /\.ls-context-menu/);
  assert.match(theme.css, /grid-template-columns: repeat\(4,/);
  assert.match(theme.css, /data:image\/png;base64,/);
  assert.match(theme.css, /data:font\/woff2;base64,/);
  const custom = html.replace("<ls-dock></ls-dock>", '<ls-action name="settings">外观</ls-action>');
  assert.equal((await parseTheme(template(custom))).dock, false);
  await assert.rejects(parseTheme(template(html.replace("<ls-dock></ls-dock>", ""))), /settings/);
});
test("v2 支持按需替换组件，组件类名参与 Tailwind 编译", async () => {
  const theme = await parseTheme(pack({
    "components/": new Uint8Array(),
    "components/toast.html": strToU8('<strong class="tracking-widest">{{ toast.message }}</strong>'),
  }));
  assert.deepEqual(Object.keys(theme.components), ["toast"]);
  assert.match(theme.css, /\.tracking-widest/);
  assert.deepEqual((await parseTheme(pack({}))).components, {});
  await assert.rejects(parseTheme(pack({
    "theme.json": strToU8('{"apiVersion":1,"name":"legacy"}'),
    "components/toast.html": strToU8("{{ toast.message }}"),
  })), /apiVersion 2/);
});
test("组件必须保留设置、可见的菜单项名称和提示内容，禁止注入额外操作", async () => {
  const settings = '<ls-action name="settings"></ls-action>';
  const menu = "<ls-menu-items>{{ item.label }}</ls-menu-items>";
  for (const [key, content] of [
    ["dock", '<ls-if name="admin">' + settings + "</ls-if>"],
    ["dock", settings + '<ls-action name="delete"></ls-action>'],
    ["dock", '<ls-action name="all">' + settings + "</ls-action>"],
    ["dock", settings + '<ls-icon name="unknown"></ls-icon>'],
    ["dock", settings + '<span onclick="run()">x</span>'],
    ["context-menu", menu + settings],
    ["context-menu", menu + menu],
    ["context-menu", '<ls-if name="admin">' + menu + "</ls-if>"],
    ["sort-menu", "<ls-menu-items>{{ item.count }}</ls-menu-items>"],
    ["category-menu", '<ls-menu-items><ls-if name="active">{{ item.label }}</ls-if></ls-menu-items>'],
    ["add-menu", "<ls-menu-icon></ls-menu-icon>" + menu],
    ["toast", "<script></script>{{ toast.message }}"],
    ["toast", "固定文本"],
    ["toast", "<ls-groups></ls-groups>{{ toast.message }}"],
  ]) {
    const file = "components/" + key + ".html";
    await assert.rejects(parseTheme(pack({ [file]: strToU8(content) })), (error) => error.message.includes(file));
  }
  await assert.rejects(parseTheme(pack({ "components/login.html": strToU8("x") })), /不支持的文件/);
  await assert.rejects(parseTheme(pack({
    "index.html": strToU8(html.replace("<ls-dock></ls-dock>", settings)),
    "components/dock.html": strToU8(settings),
  })), /保留 ls-dock/);
});
test("v1 保留原有像素系统样式和操作白名单", async () => {
  for (const chrome of [undefined, "other", ["pixel"], "pixel"]) {
    const meta = strToU8(JSON.stringify({ name: "像素背包", apiVersion: 1, chrome }));
    const theme = await parseTheme(pack({ "theme.json": meta, "index.html": strToU8(legacyHtml) }));
    assert.equal(theme.apiVersion, 1);
    assert.equal(theme.pixelChrome, chrome === "pixel");
    await assert.rejects(parseTheme(pack({
      "theme.json": meta,
      "index.html": strToU8(legacyHtml + '<ls-action name="add">新建</ls-action>'),
    })), /未知操作/);
    await assert.rejects(parseTheme(pack({ "theme.json": meta })), /不支持的标签/);
  }
});
test("v2 支持导航类名、搜索、明暗切换和新建菜单，拒绝重复导航和未知版本", async () => {
  const actions = ["search", "toggle-dark", "add"].map((name) => `<ls-action name="${name}"></ls-action>`);
  const theme = await parseTheme(template(html.replace("<ls-dock>", '<ls-dock class="tools gap-4">') + actions.join("")));
  assert.equal(theme.dockClass, "tools gap-4");
  await assert.rejects(parseTheme(template(html + "<ls-dock></ls-dock>")), /只允许一个/);
  for (const apiVersion of [0, 4, "2", "3", null]) {
    const meta = strToU8(JSON.stringify({ name: "测试", apiVersion }));
    await assert.rejects(parseTheme(pack({ "theme.json": meta })), /apiVersion/);
  }
});
test("v3 继承 v2 模板能力，脚本只能由清单显式声明，禁止内联执行和其他入口", async () => {
  const meta = JSON.parse(new TextDecoder().decode(files["theme.json"]));
  const entry = { entry: "theme.js", permissions: [] };
  const manifest = (script, apiVersion = 3) => strToU8(JSON.stringify({ ...meta, apiVersion, script }));
  const v3 = (changes = {}) => zipSync({ ...files, "theme.json": manifest(entry), "theme.js": strToU8("throw 1"), ...changes });
  const theme = await parseTheme(v3());
  assert.equal(theme.apiVersion, 3);
  assert.equal(theme.script, "throw 1");
  assert.ok(theme.layouts.preview && theme.components.dock && theme.tokens && theme.startup);
  assert.match(theme.systemCSS, /@font-face/);
  assert.equal(unpack(pack({ "theme.json": manifest(undefined) })).script, undefined);
  for (const apiVersion of [1, 2]) {
    assert.throws(() => unpack(v3({ "theme.json": manifest(entry, apiVersion) })), /apiVersion 3/);
  }
  const grants = ["events", "ui", "bookmarks", "appearance", "storage"];
  const granted = unpack(v3({ "theme.json": manifest({ ...entry, permissions: grants }) }));
  assert.deepEqual(granted.permissions, grants);
  assert.match(granted.storageId, /^[a-f0-9]{64}$/);
  for (const script of [undefined, null, "theme.js", { entry: "./theme.js" }, { ...entry, permissions: ["network"] },
    { ...entry, permissions: ["storage", "storage"] }, { ...entry, permissions: "ui" },
    { entry: "https://example.org/theme.js" }, { ...entry, extra: true }]) {
    assert.throws(() => unpack(v3({ "theme.json": manifest(script) })), /入口|权限/);
  }
  assert.throws(() => unpack(pack({ "theme.json": manifest(entry) })), /缺少 theme.js/);
  for (const invalid of [new Uint8Array([255]), strToU8("\0"), strToU8("字".repeat(22000))]) {
    assert.throws(() => unpack(v3({ "theme.js": invalid })));
  }
  assert.deepEqual(unpack(v3({ "scripts/other.js": strToU8("42") })).modules, { "scripts/other.js": "42" });
  assert.throws(() => unpack(v3({ "scripts/nested/other.js": strToU8("42") })), /不支持的文件/);
  for (const tag of ["<script>42</script>", '<div onclick="x"></div>']) {
    await assert.rejects(parseTheme(v3({ "index.html": strToU8(html + tag) })), /不支持/);
  }
  for (const tag of ['<ls-button name="go!">Go</ls-button>', '<ls-button name="go"><ls-action name="settings">设置</ls-action></ls-button>',
    '<div data-theme-id="clock"></div><p data-theme-id="clock"></p>',
    '<span data-theme-id="clock"><ls-action name="settings">设置</ls-action></span>']) {
    await assert.rejects(parseTheme(v3({ "index.html": strToU8(html + tag) })), /脚本控件|嵌套|data-theme-id/);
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
  for (const name of ["assets/a.js", "../theme.json", "assets/sub/a.svg"])
    await assert.rejects(parseTheme(pack({ [name]: strToU8("") })), /不支持的文件/);
  for (const css of ['@import "other.css";', "body{background:url(https://example.org/p.png)}"])
    await assert.rejects(parseTheme(pack({ "style.css": strToU8(css) })));
  await assert.rejects(parseTheme(new Uint8Array(maxPackage + 1)), /9 MiB/);
  await assert.rejects(parseTheme(zipSync({ "assets/large.png": new Uint8Array(maxZip) }, { level: 0 })), /1 MiB/);
  await assert.rejects(parseTheme(pack({ "assets/large.png": new Uint8Array(3 * maxZip) })), /3 MiB/);
});

test("v2 首页和组件解析原生标签、静态属性和 React 属性名", async () => {
  const theme = await parseTheme(pack({
    "index.html": strToU8(html + '<details id="tips" data-tone="jade" open style="--size: 3rem; background-color: #eee">' +
      '<summary>说明</summary><table><tr><td colspan="2"><progress max="10" value="3"></progress></td></tr></table></details>'),
    "components/toast.html": strToU8('<img alt="背包" loading="lazy" src="./assets/pack.png">{{ toast.message }}'),
  }));
  const props = (selector) => theme.props.get(theme.root.querySelector(selector));
  assert.deepEqual(props("details"), {
    id: "tips", "data-tone": "jade", open: true, style: { "--size": "3rem", backgroundColor: "#eee" },
  });
  assert.equal(props("td").colSpan, "2");
  assert.deepEqual(props("progress"), { max: 10, value: 3 });
  const image = theme.props.get(theme.components.toast.querySelector("img"));
  assert.equal(image.src, props(".pack").src);
  assert.match(image.src, /^data:image\/png;base64,/);
  assert.equal(image.loading, "lazy");
});

test("v2 内联与文件 SVG 共用静态图形规则，CSS 支持包内 image-set", async () => {
  const vector = '<svg viewBox="0 0 10 10"><defs><linearGradient id="sun"><stop offset="0" stop-color="red"/></linearGradient></defs>' +
    '<circle cx="5" cy="5" r="4" fill="url(#sun)" stroke-width="2"/></svg>';
  const theme = await parseTheme(pack({
    "index.html": strToU8(html + vector + '<img src="assets/sun.svg">'),
    "assets/sun.svg": strToU8(vector),
    "style.css": strToU8('.badge{background:image-set(url(assets/sun.svg) 1x, url("./assets/pack.png") 2x)}'),
  }));
  assert.equal(theme.props.get(theme.root.querySelector("circle")).strokeWidth, "2");
  assert.match(theme.css, /image-set\(url\("data:image\/svg\+xml;base64,/);
  assert.match(atob(theme.assets["assets/sun.svg"].split(",")[1]), /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  for (const bad of ["", "<script>test</script>", '<g onclick="x"></g>', '<use href="#icon"/>',
    '<path fill="url(https://test.local/icon)"/>', "<foreignObject><div></div></foreignObject>", "<animate/>"]) {
    const svg = "<svg>" + bad + "</svg>";
    await assert.rejects(parseTheme(template(html + svg)));
    await assert.rejects(parseTheme(pack({ "assets/a.svg": strToU8(svg) })), /assets\/a.svg/);
  }
});

test("主题页行内布局、文字和动效参数只接受简单值", async () => {
  const theme = await parseTheme(template(html + '<div id="badge" style="grid-column:span 2;font-weight:700;animation-delay:150ms"></div>'));
  assert.deepEqual(theme.props.get(theme.root.querySelector("#badge")).style, {
    gridColumn: "span 2", fontWeight: "700", animationDelay: "150ms",
  });
  for (const style of ["background:url(https://example.org)", "margin:var(--x)", "padding:1px/*test*/", "position:fixed"])
    await assert.rejects(parseTheme(template(html + '<div style="' + style + '"></div>')), /行内样式/);
});

test("v2 视频、封面和手动音频按类型解析，音视频预算独立", async () => {
  const media = { "assets/loop.webm": new Uint8Array(maxZip + 1024), "assets/music.mp3": strToU8("music") };
  const source = '<video src="assets/loop.webm" poster="assets/pack.png" autoplay muted loop></video><audio src="assets/music.mp3" controls></audio>';
  const theme = await parseTheme(zipSync({ ...basic, ...media, "index.html": strToU8(html + source) }, { level: 0 }));
  const video = theme.props.get(theme.root.querySelector("video"));
  assert.equal(video.autoPlay && video.playsInline && video.loop && video.muted, true);
  assert.equal(video.poster, theme.assets["assets/pack.png"]);
  assert.deepEqual(theme.assets[video.src], media["assets/loop.webm"]);
  assert.equal(theme.props.get(theme.root.querySelector("audio")).controls, true);
  await assert.rejects(parseTheme(pack({ "assets/large.mp4": new Uint8Array(maxMedia + 1) })), /8 MiB/);
  for (const bad of [source.replace(" muted", ""), source.replace(" controls", ""),
    source.replace("pack.png", "music.mp3"), source.replace("loop.webm", "music.mp3"),
    source.replace(" controls", " controls autoplay"), source.replace("loop.webm", "missing.mp4")])
    await assert.rejects(parseTheme(pack({ ...media, "index.html": strToU8(html + bad) })));
});

test("拒绝无效资源引用、保留 id、属性越界和影响系统操作的嵌套", async () => {
  for (const part of ['<img src="https://example.org/a.png">', '<img src="data:image/png;base64,AA==">',
    '<img src="assets/../assets/pack.png">', '<img src="assets/trail.woff2">', '<img src="assets/pack.png" srcset="a">',
    '<div id="group-2"></div>', '<div id="same"></div><span id="same"></span>', '<div style="--a:url(a)"></div>',
    '<p style="position:fixed"></p>', '<p tabindex="0"></p>', '<summary>文字</summary>',
    '<details><summary>设置</summary><ls-action name="settings"></ls-action></details>'])
    await assert.rejects(parseTheme(template(html + part)));
  await assert.rejects(parseTheme(template(html.replace("class=\"copy\"", 'id="repeated"'))), /循环/);
  for (const css of ['image-set("remote.png" 1x)', "image-set(var(--x) 1x)", "url(assets/missing.svg)", "url()"])
    await assert.rejects(parseTheme(pack({ "style.css": strToU8("body{background:" + css + "}") })));
  await assert.rejects(parseTheme(pack({
    "components/toast.html": strToU8('<svg><title>{{ toast.message }}</title></svg>'),
  })), /toast\.message/);
});

test("系统布局从包内插槽重建，必需字段不会重复或丢失", async () => {
  const layout = '<ls-panel><ls-slot name="description"></ls-slot></ls-panel>';
  const theme = await parseTheme(pack({ "dialogs/bookmark.html": strToU8(layout) }));
  assert.deepEqual(theme.layouts.bookmark.map((part) => part.name ?? part.kind),
    ["header", "panel", "name", "url", "category", "access", "password", "actions"]);
  for (const source of [layout + layout, '<ls-slot name="admin"></ls-slot>', '<ls-row style="display:none">' + layout + "</ls-row>",
    '<ls-slot name="name">保存</ls-slot>', '<input name="password">', '<script></script>', "伪造提示",
    '<ls-slot name="actions"></ls-slot>' + layout, '<ls-stack>'.repeat(8) + layout + '</ls-stack>'.repeat(8)])
    await assert.rejects(parseTheme(pack({ "dialogs/bookmark.html": strToU8(source) })), /dialogs\/bookmark/);
  await assert.rejects(parseTheme(pack({ "states/preview.html": strToU8('<ls-slot name="apply"></ls-slot>') })), /取消/);
  await assert.rejects(parseTheme(pack({ "dialogs/login.html": strToU8(layout),
    "theme.json": strToU8('{"apiVersion":1,"name":"旧版"}') })), /apiVersion 2/);
});

test("新模板必须包含必要控件，菜单命名循环不能吞掉其他操作", async () => {
  const menu = '<ls-menu-items name="open">{{ item.label }}</ls-menu-items>';
  for (const [file, source] of [
    ["search", "<ls-clear></ls-clear>"],
    ["search", '<ls-if name="admin"><ls-input></ls-input></ls-if>'],
    ["category", "<ls-toggle><ls-more></ls-more></ls-toggle>"],
    ["bookmark", "<ls-open></ls-open><ls-more></ls-more>"],
    ["bookmark", "<ls-open></ls-open><ls-more></ls-more><ls-grip></ls-grip><ls-grip></ls-grip>"],
    ["context-menu", menu],
    ["context-menu", menu + menu + "<ls-menu-items>{{ item.label }}</ls-menu-items>"],
  ]) await assert.rejects(parseTheme(pack({ ["components/" + file + ".html"]: strToU8(source) })), /components/);
  for (const bad of [
    "<ls-filter></ls-filter>", '<ls-action name="layout"><ls-action name="all"></ls-action></ls-action>',
    '<ls-command name="edit"></ls-command>', '<ls-categories><ls-categories></ls-categories></ls-categories>',
    '<ls-categories><ls-command name="delete">其他文字</ls-command></ls-categories>',
  ]) await assert.rejects(parseTheme(template(html + bad)));
});

test("双布局示例 ZIP 与目录内容一致", async () => {
  const bytes = readFileSync("public/themes/linear.zip");
  const theme = await parseTheme(bytes);
  assert.ok(theme.root.querySelector("ls-categories ls-filter"));
  for (const [name, data] of Object.entries(unzipSync(bytes)))
    assert.deepEqual(Buffer.from(data), readFileSync("themes/linear/" + name));
});

test("文档示例可以与最小首页组合并通过缓存复验", async () => {
  const docs = readFileSync("docs/THEME.md", "utf8");
  const snippets = (section) => Array.from(docs.split("## " + section)[1].split("\n## ")[0]
    .matchAll(/```html\s+([\s\S]*?)```/g), (match) => match[1]);
  const [card, sidebar, search, category] = snippets("重排首页与状态");
  const [form] = snippets("系统布局插槽");
  const [home] = snippets("最小主题");
  const theme = await parseTheme(pack({
    "index.html": strToU8(sidebar + home),
    "components/bookmark.html": strToU8(card),
    "components/search.html": strToU8(search),
    "components/category.html": strToU8(category),
    "dialogs/bookmark.html": strToU8(form),
  }));
  const { restoreTheme } = await import("../app/themes/template.ts");
  assert.deepEqual(restoreTheme(theme).layouts, theme.layouts);
  assert.throws(() => restoreTheme({ ...theme, sources: { "dialogs/login.html": "<input>" } }), /login.html/);
});

test("远山文档可独立组包，内容与源码、发布 ZIP 一致，换景、调色及恢复可用", async t => {
  const docs = readFileSync("docs/THEME.md", "utf8").replaceAll("\r\n", "\n");
  const section = docs.split("## 完整脚本主题\n")[1].split("\n## ")[0];
  const snippets = section.matchAll(/\*\*([\w.]+)\*\*\n\n```\w+\n([\s\S]*?)```/g);
  const files = Object.fromEntries(Array.from(snippets, ([, path, code]) => [path, strToU8(code)]));
  const shipped = unzipSync(readFileSync("public/themes/ridges.zip"));
  assert.deepEqual(Object.keys(files).sort(), readdirSync("themes/ridges").sort());
  assert.deepEqual(files, { ...shipped });
  for (const [path, data] of Object.entries(files))
    assert.deepEqual(Buffer.from(data), readFileSync("themes/ridges/" + path));

  const { loadEngine, createSession } = await import("../app/themes/sandbox/engine.ts");
  const { settingValues } = await import("../app/themes/sandbox/settings.ts");
  const { script, permissions, settings, canvases } = await parseTheme(zipSync(files));
  const engine = await loadEngine();
  function start(storage) {
    const vm = createSession(engine, { type: "run", source: script, config: {
      permissions, canvases, storage, settings: settingValues(settings),
      viewport: { width: 800, height: 600, scrollY: 0 },
    } });
    t.after(() => vm.dispose());
    return vm.execute;
  }
  const run = start("{}");
  const first = run();
  assert.equal(first.type, "complete");
  assert.ok(first.draw.some(([, op, color]) => op === "fillStyle" && color === "#ee8355"));
  const changed = run({ name: "settings", value: { sun: "#ffda67" } });
  assert.ok(changed.draw.some(([, op, color]) => op === "fillStyle" && color === "#ffda67"));
  const next = run({ name: "action", value: "next" });
  assert.notDeepEqual(next.draw, changed.draw);
  assert.equal(next.changes.find(change => change.id === "plate").value, "远山　/　02");
  assert.deepEqual(start(next.storage)().changes, next.changes);
});

test("主题 API 文档示例可以直接组包、预览和恢复，读写限于同一 ZIP", async () => {
  const docs = readFileSync("docs/THEME.md", "utf8").replaceAll("\r\n", "\n");
  const code = (heading, lang) => docs.split("## " + heading + "\n")[1].split("\n## ")[0]
    .split("```" + lang + "\n")[1].split("```")[0];
  const minimal = (lang) => code("最小主题", lang);
  const example = (lang) => code("JavaScript 沙盒", lang);
  const files = {
    "theme.json": strToU8(example("json")),
    "index.html": strToU8(minimal("html").replace("</h1>", "</h1>\n" + example("html"))),
    "style.css": strToU8(minimal("css") + example("css")),
    "theme.js": strToU8(example("js")),
  };
  const bytes = zipSync(files);
  const theme = await parseTheme(bytes);
  const { restoreScript } = await import("../app/themes/sandbox/script.ts");
  const restored = restoreScript(bytes);
  assert.deepEqual(restored.permissions, theme.permissions);
  assert.equal(restored.storageId, theme.storageId);
  assert.notEqual(restoreScript(zipSync({ ...files, "style.css": strToU8("") })).storageId, theme.storageId);
  const { loadEngine, createSession } = await import("../app/themes/sandbox/engine.ts");
  const session = createSession(await loadEngine(), { type: "run", source: restored.script, config: {
    permissions: restored.permissions, storage: '{"count":1}', bookmarks: { bookmarks: 6, categories: 2, pinned: 0, starred: 1 },
    appearance: { accent: "#6558df", layout: "grid", dark: false }, viewport: { width: 800, height: 600, scrollY: 0 },
  } });
  try {
    assert.ok(session.execute().changes.some((change) => change.value === "专注 1 次 · 6 枚书签"));
    assert.equal(session.execute({ name: "action", value: "add" }).storage, '{"count":2}');
    assert.equal(session.execute({ name: "action", value: "reset" }).storage, '{"count":0}');
  } finally {
    session.dispose();
  }
});
