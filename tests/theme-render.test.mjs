// Exercise the actual React tree with a local ZIP and an in-memory board. No server or credentials.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks, createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { strToU8, unzipSync, zipSync } from "fflate";
import ts from "typescript";

const app = new URL("../app/", import.meta.url).href;
const require = createRequire(import.meta.url);
process.env.MARKDOCK_THEME_CSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
const { window } = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
for (const k of ["document", "window", "AbortController", "Element", "Node", "HTMLElement", "HTMLInputElement", "location",
  "localStorage", "FormData", "Event", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"])
  globalThis[k] = window[k];
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
window.matchMedia = () => ({ matches: false });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
window.HTMLDialogElement.prototype.close = function () { this.open = false; };
window.HTMLElement.prototype.getAnimations = () => [];
window.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.fetch = async () => { throw new Error("测试禁止联网"); };

// Node can strip .ts types but needs a JSX transform for the client components.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(app) && specifier.startsWith(".") && !/\.tsx?$/.test(specifier)) {
      for (const ext of [".ts", ".tsx"]) {
        const url = new URL(specifier + ext, context.parentURL);
        if (existsSync(url)) return { url: url.href, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith(app) || !url.endsWith(".tsx")) return next(url, context);
    const source = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    return { source, format: "module", shortCircuit: true };
  },
});
const { createElement, act } = await import("react");
const { createRoot } = await import("react-dom/client");
await import("../app/themes/parse.ts");
const { default: Navigation } = await import("../app/Navigation.tsx");
const pixel = readFileSync("public/themes/pixel.zip");
const categories = [{ id: 1, name: "开发", symbol: "开发" }, { id: 2, name: "空分类", symbol: "工具" }];
const bookmarks = ["示例", "加锁"].map((name, i) => ({
  id: i + 1, name, description: i ? "" : "说明", category: 1, pin: null, starred: 0,
  icon: null, url: i ? null : "https://example.org/", access: i ? "password" : "public",
}));
async function mount(t, admin, bytes = pixel) {
  localStorage.clear();
  localStorage.setItem("markdock.activeTheme", "custom");
  localStorage.setItem("markdock.zip", Buffer.from(bytes).toString("base64"));
  const root = createRoot(document.querySelector("#root"));
  t.after(() => act(async () => root.unmount()));
  const site = { name: "测试", description: "", logo: "/icon.svg", title: "" };
  await act(async () => {
    root.render(createElement(Navigation, { initial: { admin, site, categories, bookmarks } }));
  });
  await act(async () => {});
  const frame = document.querySelector("iframe");
  assert.ok(frame, "主题应挂载");
  assert.match(frame.srcdoc, /connect-src 'none'/);
  frame.contentWindow.scrollTo = () => {};
  await act(async () => frame.dispatchEvent(new Event("load")));
  return frame.contentDocument;
}
async function click(doc, selector) {
  const el = doc.querySelector(selector);
  assert.ok(el, selector);
  await act(async () => el.click());
}

test("访客能搜索、清空、查看空星标和解锁，无法看到管理员操作", async (t) => {
  const doc = await mount(t, false);
  assert.equal(doc.querySelectorAll(".ls-open").length, 2);
  assert.equal(doc.querySelector(".grip"), null);
  assert.equal(doc.querySelector(".empty-slot"), null);
  await click(doc, ".ls-menu");
  assert.equal(doc.querySelector('[data-action="delete"]'), null);
  await click(doc, '[data-action="starred"]');
  assert.match(doc.querySelector(".ls-empty").textContent, /暂无星标/);
  await click(doc, '.ls-empty [data-action="all"]');
  const input = doc.querySelector("input");
  await act(async () => {
    Object.getOwnPropertyDescriptor(doc.defaultView.HTMLInputElement.prototype, "value").set.call(input, "<测试>");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.match(doc.querySelector(".ls-empty").textContent, /<测试>/);
  await click(doc, ".clear");
  assert.equal(input.value, "");
  await click(doc, '[aria-label="加锁"]');
  assert.ok(document.querySelector('dialog[open] input[type="password"]'));
});

test("主题布局在外观设置中只渲染主题库入口，返回后恢复原有设置", async (t) => {
  const doc = await mount(t, false);
  await click(doc, '[data-action="settings"]');
  const entry = 'dialog button[aria-label="主题库"]';
  const title = () => document.querySelector("#modalTitle").textContent;
  assert.equal(title(), "外观设置");
  assert.match(document.querySelector(entry).textContent, /像素背包/);
  assert.equal(document.querySelector("dialog .themeChoices, dialog .themeFiles, dialog .themeLibrary"), null);
  await click(document, entry);
  assert.equal(title(), "主题库");
  assert.deepEqual(Array.from(document.querySelectorAll(".themeChoices button"), button => button.textContent.trim()),
    ["Linear", "像素背包", "松湖物语"]);
  assert.deepEqual(Array.from(document.querySelectorAll(".themeHeading a[download]"), link => link.pathname),
    ["/themes/pixel.zip", "/themes/pine-lake.zip"]);
  assert.ok(document.querySelector('.themeFiles input[type="file"]'));
  assert.equal(document.querySelector("dialog .swatches"), null);
  await click(document, 'dialog [aria-label="返回外观设置"]');
  assert.equal(title(), "外观设置");
  assert.equal(document.activeElement, document.querySelector(entry));
  assert.equal(document.querySelectorAll("dialog .md-panel .toggle").length, 2);
});

test("管理员保留拖拽、空分类添加、书签字段、排序、删除确认与系统设置", async (t) => {
  const doc = await mount(t, true);
  assert.equal(doc.querySelectorAll(".grip").length, 2);
  const close = () => click(document, 'dialog [aria-label="关闭"]');
  await click(doc, ".empty-slot");
  assert.equal(document.querySelector('select[name="category"]').value, "2");
  assert.equal(document.querySelectorAll("dialog .md-panel select").length, 2);
  await close();
  await click(doc, ".ls-menu");
  const items = Array.from(doc.querySelectorAll('[role="menuitem"]'), (item) => item.dataset.action);
  assert.equal(items[0], "open");
  assert.equal(items.at(-1), "delete");
  assert.equal(new Set(items).size, items.length);
  await click(doc, '[data-action="edit"]');
  assert.equal(document.querySelector('input[name="name"]').value, "示例");
  await click(document, ".buttons .danger");
  assert.match(document.querySelector("dialog").textContent, /示例.*无法撤销/);
  await close();
  await click(doc, ".ls-group-menu");
  await click(doc, '[data-action="sort-bookmarks"]');
  assert.equal(document.querySelectorAll(".sortRow").length, 2);
  await close();
  await click(doc, '[data-action="settings"]');
  assert.equal(document.querySelectorAll("dialog .md-panel .toggle").length, 2);
  await click(document, ".siteEntry");
  assert.ok(document.querySelector('input[name="description"]'));
});

test("自定义侧栏和分类操作与当前筛选、卡片布局和权限同步", async (t) => {
  const files = unzipSync(pixel);
  files["index.html"] = strToU8(
    '<ls-action name="layout"><ls-icon></ls-icon>{{ action.label }}</ls-action>' +
    '<ls-action name="site">管理</ls-action><ls-categories><ls-filter>{{ name }} {{ count }}</ls-filter>' +
    '<ls-command name="delete"></ls-command></ls-categories>' + new TextDecoder().decode(files["index.html"]));
  const doc = await mount(t, false, zipSync(files));
  assert.equal(doc.querySelector('[data-action="site"], [data-action="delete"]'), null);
  await click(doc, '[data-action="layout"]');
  assert.equal(doc.querySelector(".ls-page").dataset.layout, "list");
  const filter = doc.querySelector("[data-selected] button");
  assert.match(filter.textContent, /开发 2/);
  await click(doc, "[data-selected] button");
  assert.equal(filter.getAttribute("aria-pressed"), "true");
});
test("Linear 双布局 ZIP 独立渲染侧栏、统计、列表与分类折叠", async (t) => {
  const doc = await mount(t, true, readFileSync("public/themes/linear.zip"));
  assert.equal(doc.querySelector(".total").textContent, "2");
  assert.equal(doc.querySelector("aside img").getAttribute("src"), "/icon.svg");
  await click(doc, ".show-side");
  assert.equal(doc.querySelector(".ls-page").dataset.sidebar, "true");
  await click(doc, "nav [data-selected] button");
  assert.equal(doc.querySelectorAll("article").length, 2);
  await click(doc, ".group [aria-expanded]");
  assert.equal(doc.querySelectorAll("article").length, 0);
  await click(doc, ".group [aria-expanded]");
  await click(doc, '.ls-dock [data-action="layout"]');
  assert.equal(doc.querySelector(".ls-page").dataset.layout, "list");
  await click(doc, '.ls-dock [data-action="sort"]');
  await click(doc, '[data-action="sort-name"]');
  assert.equal(doc.querySelector(".ls-page").dataset.sort, "name");
  assert.equal(doc.querySelector(".grip"), null);
});

test("重排系统字段后，分类、复制、退出、确认和密码控件依然绑定原数据", async (t) => {
  const files = unzipSync(pixel);
  for (const [dialog, field] of Object.entries({
    category: "symbol", copy: "url", deleteCategory: "hint", logout: "hint", unlock: "password", sort: "items",
  })) files["dialogs/" + dialog + ".html"] = strToU8('<ls-panel><ls-slot name="' + field + '"></ls-slot></ls-panel>');
  const doc = await mount(t, true, zipSync(files));
  const close = () => click(document, 'dialog [aria-label="关闭"]');
  await click(doc, ".ls-group-menu");
  await click(doc, '[data-action="edit"]');
  assert.equal(document.querySelector('dialog input[name="name"]').value, "开发");
  assert.equal(document.querySelector('dialog .md-panel input:checked').value, "开发");
  await close();
  await click(doc, ".ls-group-menu");
  await click(doc, '[data-action="delete"]');
  assert.match(document.querySelector("dialog .md-panel").textContent, /开发.*无法撤销/);
  await close();
  await click(doc, ".ls-menu");
  await click(doc, '[data-action="copy"]');
  assert.equal(document.querySelector("dialog .md-panel input[readonly]").value, bookmarks[0].url);
  await close();
  await click(doc, '[aria-label="加锁"]');
  assert.ok(document.querySelector('dialog .md-panel input[type="password"]'));
  assert.equal(doc.body.querySelector('input[type="password"]'), null);
  await close();
  await click(doc, '.ls-dock [data-action="login"]');
  assert.match(document.querySelector("dialog .md-panel").textContent, /退出后/);
});

test("等待和错误模板复用实际操作，错误消息保持主页面文本", async (t) => {
  const doc = await mount(t, true);
  const pending = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", () => pending.promise);
  await click(doc, ".ls-menu");
  await click(doc, '[data-action="star"]');
  assert.ok(doc.querySelector(".ls-loading"));
  await act(async () => pending.resolve(Response.json({ error: "暂时无法保存" }, { status: 400 })));
  assert.equal(doc.querySelector(".ls-loading"), null);
  assert.equal(document.querySelector('[role="alert"] .md-panel').textContent, "暂时无法保存");
  assert.equal(doc.body.textContent.includes("暂时无法保存"), false);
});

test.after(() => { hooks.deregister(); window.close(); });
