import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { JSDOM } from "jsdom";
import { compileSystem } from "../app/themes/system.ts";
import { unpack } from "../app/themes/parse.ts";
import { resolveTokens } from "../app/themes/tokens.ts";

function read(system, apiVersion = 2, assets = {}) {
  return unpack(zipSync({
    "theme.json": strToU8(JSON.stringify({ apiVersion, name: "青瓷", system })),
    "style.css": strToU8("dialog{display:none}"),
    "index.html": strToU8(""),
    ...assets,
  }));
}

test("旧版和空配置不改变主页面，单独声明系统样式自动获得可读配色", () => {
  for (const value of [read(), read({}), read({ dark: {} }), read({ dialog: { width: "1px" } }, 1)])
    assert.equal(value.systemCSS, "");
  const theme = read({ dialog: { width: "600px" } });
  assert.equal(theme.systemCSS, "#md-system dialog{width:min(94vw,600px)}\n");
  assert.equal(resolveTokens(theme.tokens, false, "#000000", !!theme.systemCSS)["--md-surface"], "#ffffff");
  assert.equal(resolveTokens(theme.tokens, true, "#000000", !!theme.systemCSS)["--md-scheme"], "dark");
});

test("开发规范中的系统样式示例无需额外资源即可编译", () => {
  const docs = readFileSync("docs/THEME.md", "utf8").split("## 系统样式")[1];
  const example = JSON.parse(docs.split("```json")[1].split("```")[0]);
  const { systemCSS } = read(example.system, example.apiVersion);
  assert.match(systemCSS, /@keyframes md-enter-0/);
  assert.match(systemCSS, /dialog\[data-modal="bookmark"\]/);
});

test("系统规则按弹窗、状态、屏幕和明暗模式生效，不允许任意选择器", () => {
  const { systemCSS } = read({
    "bookmark.input:focus": { borderColor: "#123456" },
    "primary:hover": { background: "linear-gradient(45deg, #eaeaea, #ffffff)" },
    "primary:disabled": { background: "#131425" },
    "option:selected": { borderWidth: "3px" },
    "login.backdrop": { background: "#00000066", blur: "12px" },
    tablet: { title: { fontSize: "18px" } },
    mobile: { form: { gap: "10px" } },
    dark: { mobile: { "sort.row:active": { background: "#151515" } } },
  });
  assert.match(systemCSS, /dialog\[data-modal="bookmark"\] input.*:focus-within\{border-color:#123456/);
  assert.match(systemCSS, /gradient.*color:#000000/);
  assert.match(systemCSS, /disabled.*color:#ffffff/);
  assert.match(systemCSS, /dialog\[data-modal="login"\]::backdrop.*blur\(12px\)/);
  assert.match(systemCSS, /@media\(max-width:960px\)/);
  assert.match(systemCSS, /@media\(max-width:540px\)\{#md-system\[data-dark="true"\] dialog\[data-modal="sort"\]/);
  const { document } = new JSDOM("<style>" + systemCSS + "</style>").window;
  assert.equal(document.styleSheets[0].cssRules.length, 8);
});

test("本地字体和背景只展开一次，主页面不接收主题样式表和网络地址", () => {
  const { systemCSS } = read({
    dialog: { image: "assets/photo.png", fontFamily: "assets/local.woff2" },
    dark: { title: { fontFamily: "assets/local.woff2" }, dialog: { image: "assets/photo.png" } },
  }, 2, { "assets/photo.png": strToU8("image"), "assets/local.woff2": strToU8("font") });
  assert.equal(systemCSS.match(/data:image\/png;base64,/g).length, 1);
  assert.equal(systemCSS.match(/data:font\/woff2;base64,/g).length, 1);
  assert.doesNotMatch(systemCSS, /display:none|https?:/);
  for (const path of ["https://example.org/a.png", "//example.org/a.png", "data:image/png;base64,AA==",
    "../assets/a.png", "/logos/a.png", "assets/missing.png", "assets/local.woff2"]) {
    assert.throws(() => read({ dialog: { image: path } }), /system.dialog.image/);
    assert.throws(() => read({ title: { fontFamily: path } }), /system.title.fontFamily/);
  }
  assert.throws(() => compileSystem({ dialog: { image: "assets/a.png" } }, 2, {
    "assets/a.png": 'data:image/png;base64,AA==");}body{display:none}',
  }), /资源无效/);
});

test("拒绝未知组件、敏感布局属性、伪造 CSS、不可读渐变和范围外数值", () => {
  for (const rule of [
    null, [], false, { ["__proto__"]: {} }, { constructor: {} }, { "input:visited": {} },
    { "login.exit": {} }, { "button,body": {} }, { "dark": { dark: {} } },
    { "dialog": { width: "299px" } }, { dialog: { duration: "401ms" } }, { title: { fontSize: "0px" } },
    { preview: { opacity: "0" } }, { danger: { background: "#ffffff" } }, { alert: { position: "fixed" } },
    { dialog: { motion: "constructor" } }, { close: { boxShadow: "inset 0 0 0 50px #000000" } },
    { input: { fontFamily: "serif;display:none" } }, { input: { borderColor: "var(--accent)" } },
    { primary: { background: "linear-gradient(0deg, #000000, #ffffff)" } },
    { primary: { background: "url(https://example.org)" } }, { icon: { size: "14px;}" } },
    { form: { padding: 20 } }, { mobile: { dialog: { width: "100vw" } } },
  ]) assert.throws(() => read(rule), /system/);
});

test("像素示例覆盖动效、暗色图片、控件、移动端和包内字体", () => {
  const { systemCSS } = unpack(readFileSync("public/themes/pixel.zip"));
  for (const pattern of ["--md-enter:md-enter", "data-dark", "max-width:540px", "@font-face", "linear-gradient", "::backdrop"])
    assert.ok(systemCSS.includes(pattern), pattern);
});

test("自定义关键帧只允许短距离变换，最后自动恢复控件原位", () => {
  const { systemCSS } = read({ dialog: { motion: [{ x: 8, opacity: 0 }, { scale: 1.02 }] } });
  assert.match(systemCSS, /@keyframes md-enter-0\{0%\{opacity:0;.*50%\{opacity:1;/);
  assert.match(systemCSS, /--md-enter:md-enter-0/);
  for (const motion of [[], Array(7).fill({}), [null], [{ x: "8" }], [{ y: 33 }], [{ scale: 0 }],
    [{ opacity: -1 }], [{ display: "none" }], [{ transform: "scale(0)" }]])
    assert.throws(() => read({ dialog: { motion } }), /system.dialog.motion/);
});
