import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { JSDOM } from "jsdom";
import { parseTheme, unpack, maxZip } from "../app/themes/parse.ts";
import { finishThemeStartup, startupScript, startupTimeout } from "../app/themes/startup.ts";

global.document = new JSDOM("").window.document;
const require = createRequire(import.meta.url);
process.env.MARKDOCK_THEME_CSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
const example = readFileSync("public/themes/pixel.zip");
const files = unzipSync(example);
const html = new TextDecoder().decode(files["index.html"]);
const basic = Object.fromEntries(Object.entries(files).filter(([path]) => !path.startsWith("components/")));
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

function boot(values, search = "") {
  const { window } = new JSDOM("", { url: "https://test.local/" + search, runScripts: "outside-only" });
  for (const [key, value] of Object.entries(values)) window.localStorage.setItem(key, value);
  let expire;
  window.setTimeout = (callback) => {
    expire = callback;
  };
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
    assert.equal(root.dataset.themeLoading, ready ? undefined : "timeout");
    assert.equal(timedOut, !ready);
  }
});

test("像素主题示例与源码一致，支持本地 Tailwind 和可选系统导航", async () => {
  const assets = readdirSync("themes/pixel/assets").map((file) => "assets/" + file);
  const components = readdirSync("themes/pixel/components").map((file) => "components/" + file);
  for (const name of ["theme.json", "index.html", "style.css", ...assets, ...components])
    assert.deepEqual(Buffer.from(files[name]), readFileSync("themes/pixel/" + name));
  const theme = await parseTheme(example);
  assert.equal(theme.dock, true);
  assert.equal(theme.apiVersion, 2);
  assert.equal(Object.keys(theme.components).length, 6);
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
    const theme = await parseTheme(pack({ "theme.json": meta }));
    assert.equal(theme.apiVersion, 1);
    assert.equal(theme.pixelChrome, chrome === "pixel");
    await assert.rejects(parseTheme(pack({
      "theme.json": meta,
      "index.html": strToU8(html + '<ls-action name="add">新建</ls-action>'),
    })), /未知操作/);
  }
});
test("v2 支持导航类名、搜索、明暗切换和新建菜单，拒绝重复导航和未知版本", async () => {
  const actions = ["search", "toggle-dark", "add"].map((name) => `<ls-action name="${name}"></ls-action>`);
  const theme = await parseTheme(template(html.replace("<ls-dock>", '<ls-dock class="tools gap-4">') + actions.join("")));
  assert.equal(theme.dockClass, "tools gap-4");
  await assert.rejects(parseTheme(template(html + "<ls-dock></ls-dock>")), /只允许一个/);
  for (const apiVersion of [0, 3, "2", null]) {
    const meta = strToU8(JSON.stringify({ name: "测试", apiVersion }));
    await assert.rejects(parseTheme(pack({ "theme.json": meta })), /apiVersion/);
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
