import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { unpack } from "../app/themes/parse.ts";
import { resolveTokens } from "../app/themes/tokens.ts";

function read(tokens, apiVersion = 2) {
  const zip = zipSync({
    "theme.json": strToU8(JSON.stringify({ apiVersion, name: "青瓷", tokens })),
    "style.css": strToU8(""),
    "index.html": strToU8(""),
  });
  return unpack(zip).tokens;
}

test("未声明变量、空配置和 v1 保持默认外观，支持只覆盖深色模式", () => {
  for (const tokens of [read(), read({}), read({ surface: "#112233" }, 1), read({ dark: {} })]) {
    assert.equal(resolveTokens(tokens, false, "#ffaacc"), undefined);
    assert.equal(resolveTokens(tokens, true, "#ffaacc"), undefined);
  }
  const darkOnly = read({ dark: { radius: "0px" } });
  assert.equal(resolveTokens(darkOnly, false, "#ffaacc"), undefined);
  assert.equal(resolveTokens(darkOnly, true, "#ffaacc")["--md-control-radius"], "0px");
});

test("基础配色与深色覆盖分别解析，未指定强调色时跟随个人主题色", () => {
  const tokens = read({
    surface: "#ffffff", radius: "16px", shadow: "none", borderWidth: "2px",
    dark: { surface: "#17182d", accent: "#ffda84", controlRadius: "3px", blur: "0px" },
  });
  const light = resolveTokens(tokens, false, "#005533");
  const dark = resolveTokens(tokens, true, "#005533");
  assert.equal(light["--md-scheme"], "light");
  assert.equal(light["--md-accent"], "#005533");
  assert.equal(light["--md-control-radius"], "8px");
  assert.equal(light["--md-on-accent"], "#ffffff");
  assert.equal(dark["--md-scheme"], "dark");
  assert.equal(dark["--md-accent"], "#ffda84");
  assert.equal(dark["--md-on-accent"], "#000000");
  assert.equal(dark["--md-control-radius"], "3px");
  assert.equal(dark["--md-radius"], "16px");
  assert.equal(dark["--md-shadow"], "none");
  assert.equal(dark["--md-border-width"], "2px");
  assert.equal(dark["--md-blur"], "0px");
  assert.deepEqual(resolveTokens(tokens, false, "#005533"), light);
});

test("拒绝未知变量、嵌套覆盖、任意 CSS、非法颜色和超范围的尺寸", () => {
  for (const value of [null, [], 0, false, "dark", { dark: null }, { dark: { dark: {} } },
    { color: "#112233" }, { surface: "#fff" }, { accent: "transparent" }, { text: "#ffffff00" },
    { dark: { danger: "var(--text)" } }, { radius: 0 }, { radius: "-2px" }, { radius: "33px" },
    { blur: "21px" }, { borderWidth: "0px" }, { controlRadius: "21px" }, { shadow: "constructor" },
    { shadow: "0 0 4px red" }, { background: "url(assets/pack.png)" }, { ["__proto__"]: "blue" }]) {
    assert.throws(() => read(value), /tokens/);
  }
});

test("低对比度配色自动修正正文、次要文字、强调和删除提示，并确保按钮文字可读", () => {
  for (const surface of ["#ffffff", "#000000", "#777777", "#737373"]) {
    const tokens = read({
      surface, background: surface === "#ffffff" ? "#000000" : "#ffffff",
      text: surface, muted: surface, danger: surface, accent: surface, border: surface,
    });
    const vars = resolveTokens(tokens, false, "#6558df");
    for (const key of ["--md-text", "--md-muted", "--md-danger", "--md-active", "--md-on-accent", "--md-border"])
      assert.notEqual(vars[key], surface);
    assert.notEqual(vars["--md-on-danger"], vars["--md-danger"]);
    assert.notEqual(vars["--md-text"], vars["--md-background"]);
  }
});
