// Run after npm run build, with local Chrome or MARKDOCK_BROWSER=msedge.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import { chromium } from "playwright-core";
import { strToU8, unzipSync, zipSync } from "fflate";

const testPassword = process.env.MARKDOCK_TEST_PASSWORD || randomUUID();

// Copy the Docker runtime inputs once. Each test still gets its own server and SQLite directory.
let root;
test.before(() => {
  if (process.env.MARKDOCK_TEST_PORT) return;
  root = mkdtempSync(resolve(".next", "sandbox-test-"));
  cpSync(".next/standalone", root, { recursive: true });
  cpSync(".next/static", resolve(root, ".next/static"), { recursive: true });
  cpSync("public", resolve(root, "public"), { recursive: true });
});
test.after(() => {
  if (root) rmSync(root, { recursive: true, maxRetries: 3 });
});

async function startStandalone(t) {
  let server;
  t.after(async () => {
    if (server && server.exitCode === null && !server.signalCode) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
  });
  const host = "127.0.0.1";
  // On Windows ephemeral ports can fall in browser-blocked ranges (e.g. 6665–6669).
  let port;
  for (let attempt = 0; attempt < 10; attempt++) {
    port = 31000 + Math.floor(Math.random() * 10000);
    const socket = createServer().listen(port, host);
    try {
      await once(socket, "listening");
    } catch (error) {
      if (error.code === "EADDRINUSE" && attempt < 9) continue;
      throw error;
    }
    socket.close();
    await once(socket, "close");
    break;
  }
  server = spawn(process.execPath, ["server.js"], {
    cwd: root, windowsHide: true, stdio: "inherit",
    env: { ...process.env, HOSTNAME: host, PORT: String(port), DATA_DIR: mkdtempSync(resolve(root, "test-data-")),
      ADMIN_PASSWORD: testPassword, SEED_DEMO: "true" },
  });
  return port;
}

async function testOrigin(t) {
  // CI starts an isolated Docker container bound to loopback.
  const port = process.env.MARKDOCK_TEST_PORT || await startStandalone(t);
  assert.match(String(port), /^\d{1,5}$/);
  const origin = "http://127.0.0.1:" + port;
  for (let i = 0; i < 100; i++) {
    if (await fetch(origin).then((r) => r.ok, () => false)) return origin;
    await delay(100);
  }
  throw new Error("测试服务启动失败");
}

function theme(source, permissions = [], markup = "", fps) {
  const files = unzipSync(readFileSync("public/themes/pixel.zip"));
  const meta = JSON.parse(new TextDecoder().decode(files["theme.json"]));
  meta.apiVersion = 3;
  meta.name = "沙盒测试";
  meta.script = { entry: "theme.js", permissions, fps };
  if (markup) files["index.html"] = strToU8(markup + new TextDecoder().decode(files["index.html"]));
  files["theme.json"] = strToU8(JSON.stringify(meta));
  files["theme.js"] = strToU8(source);
  return { name: "v3.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync(files)) };
}

const settings = '[data-action="settings"]';
const themeEntry = page => page.getByRole("button", { name: "主题库", exact: true });
async function openLibrary(page, scope = page) {
  await scope.locator(settings).click();
  await themeEntry(page).click();
}

// Inspect the server-rendered page before hydration can replace the startup cover.
async function firstPaint(page) {
  const scripts = "**/_next/static/**/*.js";
  const gate = Promise.withResolvers();
  await page.route(scripts, async route => {
    await gate.promise;
    await route.continue();
  });
  try {
    await page.reload({ waitUntil: "commit" });
    await page.locator(".app").waitFor({ state: "attached" });
    return await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const root = document.documentElement;
      const cover = getComputedStyle(root, "::before");
      return {
        theme: root.dataset.themeCover,
        color: cover.backgroundColor,
        image: cover.backgroundImage.includes("url("),
        opacity: cover.opacity,
        board: getComputedStyle(document.querySelector(".app")).display,
      };
    });
  } finally {
    gate.resolve();
    await page.waitForLoadState();
    await page.unroute(scripts);
  }
}

test("远山示例可导入、换景和刷新，窄屏与停用脚本仍能搜索", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(origin);
  await openLibrary(page);
  await page.getByLabel("导入主题 ZIP").setInputFiles("public/themes/ridges.zip");
  const frame = page.frameLocator("iframe.themeFrame");
  const plate = frame.locator('[data-theme-id="plate"]');
  const land = frame.locator('[data-theme-canvas="land"]');
  const next = frame.locator('[data-theme-action="next"]');
  await plate.filter({ hasText: "01" }).waitFor();
  await page.locator(".previewBar .primary").click();
  await next.click();
  await plate.filter({ hasText: "02" }).waitFor();
  await page.reload();
  await plate.filter({ hasText: "02" }).waitFor();
  await land.evaluate(img => img.decode());
  await page.setViewportSize({ width: 360, height: 740 });
  assert.ok(await frame.locator("html").evaluate(el => el.scrollWidth <= el.clientWidth));
  await openLibrary(page, frame);
  const before = await land.getAttribute("src");
  await page.getByLabel("落日颜色").fill("#ffd966");
  await page.waitForFunction(src => {
    const img = document.querySelector("iframe.themeFrame").contentDocument.querySelector('[data-theme-canvas="land"]');
    return img?.complete && img.naturalWidth > 0 && img.getAttribute("src") !== src;
  }, before);
  await page.getByLabel("启用主题脚本").uncheck();
  await land.waitFor({ state: "detached" });
  assert.equal(await plate.textContent(), "远山");
  assert.ok(await next.isDisabled());
  await page.getByRole("button", { name: "关闭", exact: true }).click();
  const search = frame.getByRole("searchbox");
  await search.fill("ridges-no-match");
  await frame.getByText("没有找到相关书签").waitFor();
  await search.press("Escape");
  await frame.locator(".ls-open").first().waitFor();
});

test("刷新前的第一帧跟随内置和本机主题，Linear 不闪现", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(origin);
  const frame = page.frameLocator("iframe.themeFrame");
  for (const type of ["pixel", "custom"]) {
    await openLibrary(page, type === "pixel" ? page : frame);
    if (type === "pixel") await page.getByRole("button", { name: "像素背包", exact: true }).click();
    else await page.getByLabel("导入主题 ZIP").setInputFiles("public/themes/pixel.zip");
    await page.locator(".previewBar .primary").click();
    await page.locator(".previewBar").waitFor({ state: "detached" });
    assert.deepEqual(await firstPaint(page), {
      theme: type, color: "rgb(27, 29, 67)", image: true, opacity: "1", board: "none",
    });
    await frame.locator(settings).waitFor();
  }
});

test("第三个内置主题松湖物语按需加载，取消预览、应用、刷新和停用脚本保留正确选择", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  page.setDefaultTimeout(10000);
  const packages = [];
  page.on("request", request => {
    if (request.url().includes("/themes/pine-lake.zip")) packages.push(request.url());
  });
  await page.goto(origin);
  const frame = page.frameLocator("iframe.themeFrame");
  const lake = page.getByRole("button", { name: "松湖物语", exact: true });
  const ready = frame.locator('[data-theme-ready="true"]');
  await openLibrary(page);
  assert.deepEqual(await page.locator(".themeChoices button").allTextContents(), ["Linear", "像素背包", "松湖物语"]);
  assert.ok(await page.locator(".themeChoices").evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.equal(packages.length, 0);
  await lake.click();
  await ready.waitFor();
  await page.getByText("取消预览", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => localStorage.getItem("markdock.activeTheme")), null);
  await openLibrary(page);
  await lake.click();
  await ready.waitFor();
  await page.locator(".previewBar .primary").click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => localStorage.getItem("markdock.activeTheme")), "pine-lake");
  await openLibrary(page, frame);
  assert.equal(await lake.getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".librarySelect").count(), 0);
  const demo = page.getByLabel("打开时从清晨开始快进");
  await demo.check();
  await frame.locator('[data-theme-fast="true"]').waitFor({ state: "attached" });
  const cover = await firstPaint(page);
  assert.equal(cover.theme, "pine-lake");
  assert.equal(cover.color, "rgb(19, 55, 75)");
  assert.equal(cover.board, "none");
  await ready.waitFor();
  assert.equal(await ready.getAttribute("data-theme-fast"), "true");
  assert.equal(packages.length, 1);
  assert.match(packages[0], /pine-lake\.zip\?v=[a-f0-9]{64}$/);
  await openLibrary(page, frame);
  await page.getByLabel("启用主题脚本").uncheck();
  await ready.waitFor({ state: "detached" });
  await frame.getByRole("searchbox").waitFor({ state: "attached" });
  assert.equal(await lake.getAttribute("aria-pressed"), "true");
  await page.getByRole("button", { name: "Linear", exact: true }).click();
  await page.locator("iframe.themeFrame").waitFor({ state: "detached" });
  assert.equal(await page.evaluate(() => localStorage.getItem("markdock.activeTheme")), null);
});

test("鼠标打开弹窗和菜单不选中按钮，键盘仍能定位操作", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  await page.goto(origin);
  const frame = page.frameLocator("iframe.themeFrame");
  for (const scope of [page, frame]) {
    await scope.locator(settings).click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    assert.equal(await dialog.locator("button:focus").count(), 0);
    assert.equal(await dialog.locator("#modalTitle:focus").evaluate(el => getComputedStyle(el).outlineStyle), "none");
    await themeEntry(page).click();
    assert.equal(await dialog.locator("button:focus").count(), 0);
    await page.getByRole("button", { name: "返回外观设置" }).click();
    assert.equal(await dialog.locator("button:focus").count(), 0);
    await page.keyboard.press("Tab");
    assert.notEqual(await dialog.locator("button:focus-visible").evaluate(el => getComputedStyle(el).outlineStyle), "none");
    await page.keyboard.press("Escape");
    await scope.locator('[data-action="login"]').click();
    assert.ok(await page.getByLabel("管理员密码").evaluate(input => input === document.activeElement));
    await page.keyboard.press("Escape");
    const sort = scope.locator('[data-action="sort"]');
    await sort.click();
    const items = scope.getByRole("menuitem");
    await items.first().waitFor();
    assert.equal(await scope.locator('[role="menuitem"]:focus').count(), 0);
    await page.keyboard.press("ArrowUp");
    assert.ok(await items.last().evaluate(el => el.matches(":focus-visible")));
    await page.keyboard.press("Escape");
    await sort.press("Enter");
    await items.first().waitFor();
    assert.ok(await items.first().evaluate(el => el.matches(":focus-visible")));
    await page.keyboard.press("Escape");
    if (scope === page) {
      await openLibrary(page);
      await page.getByRole("button", { name: "像素背包", exact: true }).click();
      await page.locator(".previewBar .primary").click();
      await page.locator(".previewBar").waitFor({ state: "detached" });
    }
  }
});

test("外观设置只显示当前主题入口，主题库支持返回、键盘和窄屏滚动", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 360 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  await page.goto(origin);
  const entry = themeEntry(page);
  const back = page.getByRole("button", { name: "返回外观设置" });
  const appearance = page.getByRole("dialog", { name: "外观设置" });
  const library = page.getByRole("dialog", { name: "主题库" });
  await page.locator(settings).click();
  await appearance.waitFor();
  assert.match(await entry.innerText(), /Linear/);
  assert.equal(await appearance.locator(".themeChoices, .themeLibrary, input[type=file]").count(), 0);
  await entry.press("Enter");
  await library.waitFor();
  assert.ok(await back.evaluate(el => el === document.activeElement));
  assert.equal(await library.getByRole("button", { name: "Linear" }).getAttribute("aria-pressed"), "true");
  assert.equal(await library.getByLabel("深色模式").count(), 0);
  await library.getByLabel("启用主题脚本").scrollIntoViewIfNeeded();
  assert.ok(await library.evaluate(el => el.scrollWidth <= el.clientWidth && !el.scrollTop));
  assert.ok(await back.evaluate(el => el.getBoundingClientRect().top >= 0));
  await page.keyboard.press("Escape");
  await appearance.waitFor();
  assert.ok(await entry.evaluate(el => el === document.activeElement));
  await entry.click();
  await back.click();
  await appearance.waitFor();
  await entry.click();
  await library.getByRole("button", { name: "像素背包", exact: true }).click();
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  await page.frameLocator("iframe.themeFrame").locator(settings).click();
  assert.match(await entry.innerText(), /像素背包/);
  await entry.click();
  await library.getByRole("button", { name: "Linear" }).click();
  await back.click();
  assert.match(await entry.innerText(), /Linear/);
  await page.keyboard.press("Escape");
  await appearance.waitFor({ state: "detached" });
});

test("私有主题库跨设备复用，本机独立选择，访客保留本机主题，注销隐藏私有主题", async t => {
  if (process.env.MARKDOCK_TEST_PORT && !process.env.MARKDOCK_TEST_PASSWORD) return t.skip("测试容器未配置临时密码");
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const desktop = await browser.newPage();
  const laptop = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  for (const page of [desktop, laptop]) {
    page.setDefaultTimeout(8000);
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin);
  }
  const frame = page => page.frameLocator("iframe.themeFrame");
  const close = async page => {
    await page.getByRole("button", { name: "关闭", exact: true }).click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
  };
  const login = async page => {
    await page.locator('[data-action="login"]').click();
    await page.getByLabel("管理员密码").fill(testPassword);
    await page.locator("dialog .primary").click();
    await page.locator("dialog[open]").waitFor({ state: "detached" });
  };
  const select = (page, name) => page.locator(".librarySelect").filter({ hasText: name });
  const apply = async page => {
    await page.locator(".previewBar .primary").click();
    await page.locator(".previewBar").waitFor({ state: "detached" });
  };
  const upload = (page, file) => page.getByLabel("导入主题 ZIP").setInputFiles(file);
  const cancel = page => page.getByText("取消预览", { exact: true }).click();
  const first = theme('MarkDock.state.set("demo", "private")');
  const second = "public/themes/linear.zip";
  const importedName = JSON.parse(new TextDecoder().decode(unzipSync(readFileSync(second))["theme.json"])).name;
  await openLibrary(desktop);
  await upload(desktop, second);
  await cancel(desktop);
  await openLibrary(desktop);
  await upload(desktop, "public/themes/pixel.zip");
  await cancel(desktop);
  await desktop.reload();
  await openLibrary(desktop);
  await select(desktop, importedName).waitFor();
  assert.equal(await desktop.locator(".librarySelect").count(), 2);
  assert.equal(await desktop.getByText(/私有主题库/).count(), 0);
  await close(desktop);
  await login(desktop);
  const requests = [];
  desktop.on("request", req => { if (req.url() === origin + "/api/themes") requests.push(req.method()); });
  await desktop.locator(settings).click();
  await themeEntry(desktop).waitFor();
  assert.deepEqual(requests, []);
  await themeEntry(desktop).click();
  await desktop.getByRole("region", { name: "私有主题库" }).locator(".libraryHeading small").waitFor();
  assert.deepEqual(requests, ["GET"]);
  await desktop.getByLabel("管理主题 " + importedName).click();
  await desktop.getByRole("button", { name: "存入私有库" }).click();
  await desktop.getByText(/已同步/).waitFor();
  await upload(desktop, first);
  await frame(desktop).locator('[data-theme-demo="private"]').waitFor();
  await apply(desktop);
  await login(laptop);
  await openLibrary(laptop);
  await select(laptop, "沙盒测试").waitFor();
  assert.equal(await laptop.locator(".librarySelect").count(), 2);
  assert.equal(await laptop.locator(".themeLibrary").evaluate(el => el.scrollWidth <= el.clientWidth), true);
  await select(laptop, importedName).click();
  await apply(laptop);
  assert.deepEqual(await firstPaint(desktop), {
    theme: "private", color: "rgb(27, 29, 67)", image: true, opacity: "1", board: "none",
  });
  await laptop.reload();
  await frame(desktop).locator('[data-theme-demo="private"]').waitFor();
  await laptop.locator('iframe.themeFrame[title="' + importedName + '"]').waitFor();
  await frame(desktop).locator('[data-action="login"]').click();
  await desktop.locator("dialog .primary").click();
  await desktop.locator("iframe.themeFrame").waitFor({ state: "detached" });
  assert.equal(await desktop.evaluate(() => sessionStorage.getItem("markdock.themeStartup")), null);
  assert.equal((await firstPaint(desktop)).theme, undefined);
  await openLibrary(desktop);
  assert.equal(await select(desktop, "沙盒测试").count(), 0);
  assert.equal(await desktop.getByText(/私有主题库/).count(), 0);
  await close(desktop);
  await openLibrary(laptop, frame(laptop));
  await laptop.getByLabel("管理主题 沙盒测试").click();
  const download = laptop.waitForEvent("download");
  await laptop.getByRole("button", { name: "下载 ZIP" }).click();
  assert.deepEqual(readFileSync(await (await download).path()), first.buffer);
  await laptop.getByLabel("管理主题 沙盒测试").click();
  await laptop.getByRole("button", { name: "删除", exact: true }).click();
  await laptop.getByRole("button", { name: "确认删除" }).click();
  await select(laptop, "沙盒测试").waitFor({ state: "detached" });
  await close(laptop);
  await login(desktop);
  await openLibrary(desktop);
  await desktop.getByText(/无法恢复主题/).waitFor();
  assert.equal(await select(desktop, "沙盒测试").count(), 0);
  assert.deepEqual(errors, []);
});

test("生产包在仅允许本站请求的 Chromium 内运行 v3，预览、缓存、超时和安全模式互不影响", async (t) => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  const external = [];
  const errors = [];
  const workers = [];
  await page.context().route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("worker", (worker) => workers.push(worker.url()));
  const ready = () => page.waitForEvent("console", (message) => message.text() === "[MarkDock theme.js] ready");
  const upload = (source) => page.getByLabel("导入主题 ZIP").setInputFiles(theme(source));
  const frame = page.frameLocator("iframe.themeFrame");
  await page.goto(origin);
  await openLibrary(page);
  await page.getByLabel("导入主题 ZIP").setInputFiles("public/themes/pixel.zip");
  await frame.locator(".ls-open").first().waitFor();
  await page.getByText("取消预览", { exact: true }).click();
  await openLibrary(page);
  assert.equal(workers.length, 0);
  await Promise.all([ready(), upload('if (typeof fetch !== "undefined" || typeof document !== "undefined") throw 1; console.log("ready")')]);
  assert.equal(await page.locator("iframe.themeFrame").getAttribute("sandbox"), "allow-same-origin");
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(workers.length, 1);
  await Promise.all([ready(), page.reload()]);
  await openLibrary(page, frame);
  await upload("while (true) {}");
  await page.locator('.previewBar [role="alert"]').filter({ hasText: /超时/ }).waitFor();
  await frame.locator("input").first().fill("GitHub");
  await frame.locator(".ls-open").first().waitFor();
  await Promise.all([ready(), page.getByText("取消预览", { exact: true }).click()]);
  assert.equal(workers.length, 4);
  await page.goto(origin + "/?safe=1");
  await openLibrary(page);
  await page.getByLabel("导入主题 ZIP").waitFor({ state: "attached" });
  await page.evaluate(() => { window.Worker = undefined; });
  await upload('console.log("unreachable")');
  await page.locator('.previewBar [role="alert"]').filter({ hasText: /无法启动/ }).waitFor();
  await frame.locator(".ls-open").first().waitFor();
  assert.equal(workers.length, 4);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
});

test("主题 API 在真实 Worker 中更新页面，预览隔离，停用、重启和事件错误恢复静态内容", async (t) => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], workers = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("worker", (w) => workers.push(w));
  const frame = page.frameLocator("iframe.themeFrame");
  const toggle = page.getByLabel("启用主题脚本");
  const value = frame.locator('[data-theme-id="counter"]');
  const button = frame.locator('[data-theme-action="add"]');
  const file = theme(`
    const { on, storage, state, ui, bookmarks } = MarkDock;
    on("ready", () => {
      if (Object.keys(bookmarks.stats()).sort().join() !== "bookmarks,categories,pinned,starred" || !bookmarks.count()) throw 1;
      state.set("count", storage.get("count") || 0);
      ui.addClass("counter", "active");
      ui.setStyle("counter", "--theme-accent", "#eee");
      MarkDock.style.set("--theme-scale", 2);
    });
    state.subscribe("count", n => ui.setText("counter", "<b>" + n + "</b>"));
    on("action:add", () => {
      state.set("count", state.get("count") + 1);
      storage.set("count", state.get("count"));
    });
    on("action:fail", () => { while(true){} });
    on("time", t => state.set("tick", t));
    on("pointermove", p => state.set("x", p.clientX));
    on("viewport", v => state.set("width", v.width));
    on("appearance", a => state.set("dark", a.dark));
  `, ["events", "bookmarks", "ui", "storage", "appearance"], `
    <div style="padding:40px">
      <span data-theme-id="counter">静态</span>
      <ls-button name="add">加一</ls-button>
      <ls-button name="fail">超时</ls-button>
    </div>`);
  const upload = () => page.getByLabel("导入主题 ZIP").setInputFiles(file);
  const count = (n) => frame.locator('.ls-page[data-theme-count="' + n + '"]').waitFor();
  await page.goto(origin);
  await openLibrary(page);
  await upload();
  await count(0);
  await button.click();
  await count(1);
  assert.equal(await value.innerText(), "<b>1</b>");
  assert.equal(await value.locator("b").count(), 0);
  assert.equal(await value.getAttribute("class"), "active");
  assert.equal(await value.evaluate((el) => el.style.getPropertyValue("--theme-accent")), "#eee");
  await page.getByText("取消预览", { exact: true }).click();
  await openLibrary(page);
  await upload();
  await count(0);
  await button.click();
  await count(1);
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  await page.reload();
  await count(1);
  await page.setViewportSize({ width: 970, height: 820 });
  await page.mouse.move(314, 216);
  await frame.locator('.ls-page[data-theme-tick][data-theme-x="314"][data-theme-width="970"]').waitFor();
  await frame.locator("input").first().fill("GitHub");
  assert.equal(await value.innerText(), "<b>1</b>");
  await frame.locator(settings).click();
  await page.getByLabel("深色模式").check();
  await frame.locator('.ls-page[data-theme-dark="true"]').waitFor();
  await themeEntry(page).click();
  await toggle.uncheck();
  assert.equal(await value.innerText(), "静态");
  assert.ok(await button.isDisabled());
  assert.equal(await frame.locator(".ls-page").evaluate((el) => el.style.getPropertyValue("--theme-scale")), "");
  await page.reload();
  await value.waitFor();
  assert.equal(workers.length, 3);
  await openLibrary(page, frame);
  await toggle.check();
  await count(1);
  await page.mouse.click(8, 8);
  await frame.locator('[data-theme-action="fail"]').click();
  await page.getByRole("alert").filter({ hasText: /超时/ }).waitFor();
  assert.equal(await value.innerText(), "静态");
  assert.ok(await button.isDisabled());
  await frame.locator(".ls-open").first().waitFor();
  assert.deepEqual(errors, []);
});

test("高级交互在真实 Worker 中加载本地模块、响应设置、隔离预览、重启并控制包内音频", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [], workers = [], external = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("worker", worker => workers.push(worker));
  await page.context().route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  const sample = theme(`
    import { format } from "./scripts/count.js";
    const { settings, ui, on, audio, state, animation } = MarkDock;
    const render = () => ui.setText("summary", format(settings.get("size"), settings.get("show"), settings.get("color")));
    render();
    for (const key of ["size", "show", "color"]) settings.onChange(key, render);
    ui.create("panel", "song-button", "button", "播放音频");
    audio.play("song");
    on("action:song-button", () => {
      audio.setVolume("song", 0.25);
      audio.play("song");
      ui.remove("song-button");
    });
    on("action:broken", () => { throw Error("failure"); });
    setTimeout(() => state.set("timeout", true), 25);
    animation.tween(50, p => state.set("animated", p));
    console.log("module ok");
  `, ["ui", "events", "media"], `
    <div style="padding:40px">
      <span data-theme-id="summary">静态</span><div data-theme-id="panel"></div>
      <ls-button name="broken">触发异常</ls-button>
      <audio id="song" src="assets/test.wav" controls loop></audio>
    </div>`);
  const files = unzipSync(sample.buffer);
  const meta = JSON.parse(new TextDecoder().decode(files["theme.json"]));
  meta.settings = [
    { key: "size", label: "星星数量", type: "slider", min: 1, max: 10, default: 3 },
    { key: "show", label: "显示星星", type: "switch", default: true },
    { key: "color", label: "星星颜色", type: "color", default: "#ffffff" },
  ];
  files["theme.json"] = strToU8(JSON.stringify(meta));
  files["scripts/count.js"] = strToU8('export const format = (...values) => values.join("|")');
  // A one-second silent mono PCM clip.
  const wav = Buffer.alloc(8044, 128);
  Buffer.from("52494646641f000057415645666d74201000000001000100401f0000401f00000100080064617461401f0000", "hex").copy(wav);
  files["assets/test.wav"] = wav;
  sample.buffer = Buffer.from(zipSync(files));
  const frame = page.frameLocator("iframe.themeFrame");
  const open = () => openLibrary(page, frame);
  const close = () => page.getByRole("button", { name: "关闭", exact: true }).click();
  const upload = async () => {
    await openLibrary(page);
    await page.getByLabel("导入主题 ZIP").setInputFiles(sample);
  };
  const saved = () => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("markdock.settings.")).length);
  const summary = text => frame.locator('[data-theme-id="summary"]').filter({ hasText: text }).waitFor();
  const player = frame.locator("#song");
  const button = frame.locator('[data-theme-action="song-button"]');
  await page.goto(origin);
  await upload();
  await summary("3|true|#ffffff");
  await frame.locator('.ls-page[data-theme-timeout="true"][data-theme-animated="1"]').waitFor();
  assert.ok(await player.evaluate(el => el.paused));
  await button.click();
  await button.waitFor({ state: "detached" });
  await page.waitForFunction(() => document.querySelector("iframe.themeFrame").contentDocument.querySelector("#song")?.paused === false);
  assert.equal(await player.evaluate(el => el.volume), 0.25);
  await open();
  await page.getByLabel("显示星星").uncheck();
  await summary("3|false|#ffffff");
  assert.equal(await saved(), 0);
  await close();
  await page.getByText("取消预览", { exact: true }).click();
  await upload();
  await summary("3|true|#ffffff");
  await open();
  await page.getByRole("slider", { name: "星星数量" }).press("End");
  await page.getByLabel("星星颜色").fill("#abcdef");
  await summary("10|true|#abcdef");
  await page.getByText("主题开发者工具", { exact: true }).click();
  await page.getByLabel("脚本日志").filter({ hasText: "module ok" }).waitFor();
  assert.equal(workers.length, 2);
  await close();
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(await saved(), 1);
  assert.equal(workers.length, 2);
  await page.reload();
  await summary("10|true|#abcdef");
  await open();
  await page.getByRole("button", { name: "恢复默认", exact: true }).click();
  await summary("3|true|#ffffff");
  assert.equal(await saved(), 0);
  await page.getByText("主题开发者工具", { exact: true }).click();
  await page.getByRole("button", { name: "停止脚本" }).click();
  await summary("静态");
  assert.equal(await button.count(), 0);
  assert.ok(await page.getByLabel("启用主题脚本").isChecked());
  await page.getByRole("button", { name: "重启脚本" }).click();
  await summary("3|true|#ffffff");
  assert.equal(workers.length, 4);
  await close();
  await frame.locator('[data-theme-action="broken"]').click();
  await summary("静态");
  await open();
  await page.getByText("主题开发者工具", { exact: true }).click();
  await page.getByText(/action:broken/).waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
});

test("离屏画布绘制真实像素，按帧暂停恢复，指针按 CSS 比例换算，停用与异常移除画布", async (t) => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true });
  page.setDefaultTimeout(8000);
  const errors = [], external = [], workers = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("worker", worker => workers.push(worker));
  await page.context().route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  const frame = page.frameLocator("iframe.themeFrame");
  const toggle = page.getByLabel("启用主题脚本");
  const sky = frame.locator('[data-theme-canvas="sky"]');
  const lake = frame.locator('[data-theme-canvas="lake"]');
  const root = frame.locator(".ls-page");
  const wait = selector => frame.locator(".ls-page" + selector).waitFor();
  const file = theme(`
    const sky = MarkDock.canvas.get("sky");
    const ctx = sky.getContext("2d");
    const lake = MarkDock.canvas.get("lake").getContext("2d");
    const gradient = ctx.createRadialGradient(20, 20, 0, 20, 20, 25);
    gradient.addColorStop(0, "#ff0000");
    gradient.addColorStop(1, "#ff0000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 80, 40);
    ctx.font = "bold 12px sans-serif";
    ctx.fillStyle = "#fff";
    ctx.fillText("Hi", 40, 14);
    ctx.save();
    ctx.translate(15,12);
    ctx.beginPath(); ctx.moveTo(0,0); ctx.quadraticCurveTo(3,5,10,0); ctx.stroke();
    ctx.restore();
    lake.drawImage("assets/star.png", 0, 0, 20, 20, 0, 0, 20, 20);
    let frames = 0;
    function draw(time) {
      lake.fillStyle = "#00ff00";
      lake.fillRect(22, 0, 10, 10);
      MarkDock.state.set("frames", ++frames);
      if (frames === 3) MarkDock.state.set("animated", true);
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
    sky.on("pointerdown", e => MarkDock.state.set("point", [e.pointerType, Math.round(e.x), Math.round(e.y)].join("-")));
    MarkDock.on("suspend", () => MarkDock.state.set("hidden", true));
    MarkDock.on("resume", () => MarkDock.state.set("hidden", false));
    MarkDock.on("action:fail", () => ctx.drawImage("assets/missing.png",0,0));
  `, ["canvas", "events"], `
    <div style="padding:36px">
      <ls-canvas name="sky" width="80" height="40" class="w-40 h-20"></ls-canvas>
      <ls-canvas name="lake" width="32" height="20"></ls-canvas>
      <ls-button name="fail">绘图失败</ls-button>
    </div>`);
  await page.goto(origin);
  await openLibrary(page);
  await page.getByLabel("导入主题 ZIP").setInputFiles(file);
  await wait("[data-theme-animated]");
  // Pixel readback from an offscreen surface alone cannot prove the iframe displays it.
  const pixel = async (layer, x, y) => Array.from(await sharp(await layer.screenshot())
    .extract({ left: x, top: y, width: 1, height: 1 }).ensureAlpha().raw().toBuffer());
  assert.deepEqual(await pixel(sky, 2, 2), [255, 0, 0, 255]);
  assert.deepEqual(await pixel(lake, 25, 2), [0, 255, 0, 255]);
  assert.ok(await lake.evaluate(node => {
    const ctx = node.ownerDocument.createElement("canvas").getContext("2d");
    ctx.drawImage(node, 0, 0);
    return ctx.getImageData(0, 0, 20, 20).data.some(n => n > 0);
  }));
  assert.equal(await page.locator("iframe.themeFrame").getAttribute("sandbox"), "allow-same-origin");
  await sky.evaluate(node => { node.style.width = "160px"; node.style.height = "80px"; });
  await sky.click({ position: { x: 50, y: 40 } });
  await wait('[data-theme-point="mouse-25-20"]');
  await sky.tap({ position: { x: 60, y: 20 } });
  await wait('[data-theme-point="touch-30-10"]');
  const visibility = hidden => page.evaluate(hidden => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await visibility(true);
  await wait('[data-theme-hidden="true"]');
  const paused = await root.getAttribute("data-theme-frames");
  await delay(150);
  assert.equal(await root.getAttribute("data-theme-frames"), paused);
  await visibility(false);
  await wait('[data-theme-hidden="false"]:not([data-theme-frames="' + paused + '"])');
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(workers.length, 1);
  await page.reload();
  await wait("[data-theme-animated]");
  assert.deepEqual(await pixel(sky, 2, 2), [255, 0, 0, 255]);
  await openLibrary(page, frame);
  await page.getByText(/画布绘图与动画/).waitFor();
  await toggle.uncheck();
  await sky.waitFor({ state: "detached" });
  await toggle.check();
  await wait("[data-theme-animated]");
  await page.mouse.click(8, 8);
  await frame.locator('[data-theme-action="fail"]').click();
  await sky.waitFor({ state: "detached" });
  assert.equal(await root.getAttribute("data-theme-frames"), null);
  await frame.locator("input").first().fill("GitHub");
  await frame.locator(".ls-open").first().waitFor();
  const count = workers.length;
  await page.addInitScript(() => { window.OffscreenCanvas = undefined; });
  await page.reload();
  await frame.locator(".ls-open").first().waitFor();
  await frame.locator(settings).click();
  await page.getByRole("alert").filter({ hasText: /无法启动/ }).waitFor();
  assert.equal(await sky.count(), 0);
  assert.equal(workers.length, count);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
});

test("原生背景、局部 PNG 和前景混排，缩放保留会话，停用、取消和传输失败恢复静态页面", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(8000);
  const errors = [], workers = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("worker", w => workers.push(w));
  const files = {
    "theme.json": strToU8(JSON.stringify({ apiVersion: 3, name: "混合绘图",
      script: { entry: "theme.js", permissions: ["events", "canvas"], fps: 60 } })),
    "index.html": strToU8(`
      <ls-canvas name="back" layer="background" class="not-host"></ls-canvas>
      <ls-canvas name="local" width="60" height="40" class="local"></ls-canvas>
      <ls-canvas name="front" layer="foreground" width="100" height="100"></ls-canvas>
      <ls-button name="press" class="press">切换</ls-button>
      <ls-action name="settings">设置</ls-action><ls-search></ls-search>
      <ls-groups><ls-category></ls-category><ls-bookmark>{{ name }}</ls-bookmark></ls-groups>`),
    "style.css": strToU8(`
      .local{position:fixed;z-index:2;left:25%;top:50%;width:50%;height:10%}
      .press{position:fixed;z-index:2;right:20%;top:70%}
      .ls-page:not([data-canvas-background]){background:#fff;min-height:100vh}
      body{padding-top:80px}
    `),
    "theme.js": strToU8(`
      const back = MarkDock.canvas.get("back"), ctx = back.getContext("2d");
      const local = MarkDock.canvas.get("local"), ink = local.getContext("2d");
      const front = MarkDock.canvas.get("front"), glow = front.getContext("2d");
      if (typeof document !== "undefined" || typeof OffscreenCanvas !== "undefined" || back.on) throw 1;
      function paint() {
        ctx.fillStyle = "#22aa66";
        ctx.fillRect(0, 0, back.width, back.height);
        MarkDock.state.set("size", back.width + "x" + back.height);
      }
      paint();
      MarkDock.on("viewport", paint);
      ink.fillStyle = "#1234ff";
      ink.fillRect(0, 0, 60, 40);
      local.on("pointerdown", () => MarkDock.state.set("clicked", true));
      MarkDock.on("action:press", () => {
        if (MarkDock.state.get("pressed")) throw 1;
        MarkDock.state.set("pressed", true);
      });
      requestAnimationFrame(() => {
        glow.fillStyle = "#ef1234";
        glow.fillRect(50, 0, 50, 100);
        MarkDock.state.set("drawn", true);
      });
    `),
  };
  const upload = () => page.getByLabel("导入主题 ZIP").setInputFiles({
    name: "layers.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync(files)),
  });
  const frame = page.frameLocator("iframe.themeFrame");
  const layers = page.locator(".themeLayers canvas");
  const ready = size => frame.locator('[data-theme-drawn][data-theme-size="' + size + '"]').waitFor();
  async function colors() {
    const { data, info } = await sharp(await page.screenshot({ scale: "css" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const color = x => {
      const offset = (Math.floor(info.height * .55) * info.width + Math.floor(info.width * x)) * 3;
      return data.subarray(offset, offset + 3).toString("hex");
    };
    return [color(.1), color(.4), color(.6)];
  }
  async function checkPixels() {
    // The startup cover fades out independently of the Worker and browser compositor.
    const expected = ["22aa66", "1234ff", "ef1234"];
    for (let i = 0; i < 12; i++) {
      const pixels = await colors();
      if (pixels.every((p, j) => p === expected[j])) return;
      await delay(50);
    }
    assert.deepEqual(await colors(), expected);
  }
  const open = () => openLibrary(page);
  await page.goto(origin);
  await open();
  await upload();
  await ready("1600x1000");
  assert.equal(await layers.count(), 2);
  assert.equal(await page.locator(".not-host").count(), 0);
  assert.equal(await page.locator("iframe.themeFrame").getAttribute("sandbox"), "allow-same-origin");
  assert.match(await frame.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content"), /script-src 'none'/);
  assert.equal(await frame.locator("img[data-theme-canvas]").count(), 1);
  await checkPixels();
  await frame.locator(".local").click({ position: { x: 280, y: 25 } });
  await frame.locator("[data-theme-clicked]").waitFor();
  await frame.locator(".press").click();
  await frame.locator("[data-theme-pressed]").waitFor();
  await page.setViewportSize({ width: 500, height: 750 });
  await ready("1000x1500");
  await checkPixels();
  assert.equal(workers.length, 1);
  await page.getByText("取消预览", { exact: true }).click();
  await layers.first().waitFor({ state: "detached" });
  await open();
  await upload();
  await ready("1000x1500");
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(workers.length, 2);
  await page.addInitScript(() => {
    const observe = new MutationObserver(records => {
      if (!records.some(record => record.oldValue === "pending")) return;
      const doc = document.querySelector("iframe.themeFrame")?.contentDocument;
      window.revealedCanvas = !!doc?.querySelector(".ls-page[data-canvas-background]");
      observe.disconnect();
    });
    observe.observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["data-theme-loading"] });
  });
  await page.reload();
  await ready("1000x1500");
  assert.equal(await page.evaluate(() => window.revealedCanvas), true);
  await checkPixels();
  await page.locator(".themeExit").click();
  await themeEntry(page).click();
  const toggle = page.getByLabel("启用主题脚本");
  await toggle.uncheck();
  await layers.first().waitFor({ state: "detached" });
  await toggle.check();
  await ready("1000x1500");
  assert.equal(await layers.count(), 2);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "外观设置" }).waitFor();
  await page.keyboard.press("Escape");
  await frame.locator(".press").click();
  await frame.locator("[data-theme-pressed]").waitFor();
  await frame.locator(".press").click();
  await layers.first().waitFor({ state: "detached" });
  await frame.locator(".ls-page:not([data-canvas-background])").waitFor();
  assert.equal(await frame.locator("img[data-theme-canvas]").count(), 0);
  await page.addInitScript(() => { HTMLCanvasElement.prototype.transferControlToOffscreen = undefined; });
  await page.reload();
  await page.getByRole("alert").filter({ hasText: /无法启动/ }).waitFor();
  assert.equal(await layers.count(), 0);
  await frame.locator("input").fill("GitHub");
  await frame.locator(".ls-open").first().waitFor();
  assert.deepEqual(errors, []);
});

test("持续绘图遵守帧率偏好，超额回退和多次重启均释放 Worker、图层和计时器", async t => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const file = theme(`
    const { state, canvas, on, storage } = MarkDock;
    const sky = canvas.get("sky"), ctx = sky.getContext("2d");
    let seq = 0, ticks = 0;
    setInterval(() => state.set("ticks", ++ticks), 50);
    function draw(now) {
      ctx.clearRect(0, 0, sky.width, sky.height);
      ctx.fillStyle = "#aaccee";
      for (let i = 0; i < 64; i++) ctx.fillRect((now / 30 + 71 * i) % sky.width, i * 20, 2, 2);
      state.set("frame", ++seq + "," + now);
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
    on("action:limit", () => {
      storage.set("discard", true);
      for (let i = 0; i < 33; i++) setTimeout(() => {}, 1000);
    });
  `, ["events", "canvas", "storage"], `
    <ls-canvas name="sky" layer="foreground"></ls-canvas>
    <div style="padding:48px"><ls-button name="limit">超过计时器额度</ls-button></div>
  `, 60);
  const frame = page.frameLocator("iframe.themeFrame");
  const root = frame.locator(".ls-page");
  const layers = page.locator(".themeLayers canvas");
  const ready = () => frame.locator("[data-theme-frame][data-theme-ticks]").waitFor();
  await page.goto(origin);
  await openLibrary(page);
  await page.getByLabel("导入主题 ZIP").setInputFiles(file);
  await ready();
  await page.locator(".previewBar .primary").click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  for (const fps of [60, 30]) {
    await page.emulateMedia({ reducedMotion: fps === 60 ? "no-preference" : "reduce" });
    const read = () => root.evaluate(node => {
      const [count, time] = node.dataset.themeFrame.split(",").map(Number);
      return { count, time, ticks: Number(node.dataset.themeTicks) };
    });
    const before = await read();
    // Timers inside the script-free iframe are intentionally unavailable.
    await delay(1500);
    const after = await read();
    const sample = { count: after.count - before.count, duration: after.time - before.time, ticks: after.ticks - before.ticks };
    assert.ok(sample.count >= 3 && sample.ticks > 0, JSON.stringify(sample));
    // Allow one in-flight frame at the preference change and the scheduler's 0.5 ms tolerance.
    assert.ok(sample.count <= sample.duration / (1000 / fps - 0.5) + 1, JSON.stringify(sample));
    t.diagnostic(browser.version() + "，2560×1440，目标 " + fps + " FPS，实际完成 " +
      (sample.count * 1000 / sample.duration).toFixed(1) + " FPS");
  }
  await frame.locator("input[type=search]").fill("GitHub");
  await frame.locator(".ls-open").first().waitFor();
  assert.equal(page.workers().length, 1);
  await Promise.all([
    page.workers()[0].waitForEvent("close", { timeout: 10000 }),
    frame.locator('[data-theme-action="limit"]').click(),
    page.getByRole("alert").filter({ hasText: /资源限制/ }).waitFor(),
  ]);
  assert.equal(await layers.count(), 0);
  assert.equal(await root.getAttribute("data-theme-ticks"), null);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith("markdock.script."))), false);
  await openLibrary(page, frame);
  await page.getByText("主题开发者工具", { exact: true }).click();
  await page.getByText(/action:limit/).waitFor();
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "重启脚本" }).click();
    await ready();
    assert.equal(page.workers().length, 1);
    assert.equal(await layers.count(), 1);
    await Promise.all([
      page.workers()[0].waitForEvent("close", { timeout: 10000 }),
      page.getByRole("button", { name: "停止脚本" }).click(),
    ]);
    assert.equal(page.workers().length, 0);
    assert.equal(await layers.count(), 0);
    assert.equal(await root.getAttribute("data-theme-frame"), null);
  }
  assert.deepEqual(errors, []);
});

test("点击遮罩、关闭、取消和 Escape 都保留弹窗及遮罩的退场动画，减少动态效果立即关闭", async (t) => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  page.setDefaultTimeout(5000);
  await page.goto(origin);
  const dialog = page.locator("dialog[open]");
  async function dismiss(click) {
    await dialog.evaluate(async (node) => {
      await Promise.all(node.getAnimations().map(a => a.finished));
      window.exitFrames = [];
      function sample() {
        if (!node.open) return;
        if (node.inert) window.exitFrames.push([
          Number(getComputedStyle(node).opacity), Number(getComputedStyle(node, "::backdrop").opacity),
        ]);
        requestAnimationFrame(sample);
      }
      sample();
    });
    await click();
    await dialog.waitFor({ state: "detached" });
    const frames = await page.evaluate(() => window.exitFrames);
    for (const i of [0, 1]) assert.ok(frames.some(pair => pair[i] > 0 && pair[i] < 1), JSON.stringify(frames));
  }
  const backdrop = () => page.mouse.click(8, 8);
  await page.locator(settings).click();
  await page.locator("#modalTitle").hover();
  await page.mouse.down();
  await page.mouse.move(8, 8);
  await page.mouse.up();
  assert.ok(await dialog.evaluate(node => !node.inert));
  await dismiss(backdrop);
  await openLibrary(page);
  await page.getByLabel("导入主题 ZIP").setInputFiles("public/themes/pixel.zip");
  await page.getByText("应用主题", { exact: true }).click();
  const frame = page.frameLocator("iframe.themeFrame");
  for (const close of [backdrop, () => page.getByLabel("关闭", { exact: true }).click(), () => page.keyboard.press("Escape")]) {
    await frame.locator(settings).click();
    await dismiss(close);
  }
  await frame.locator('[data-action="login"]').click();
  await dismiss(() => page.getByRole("button", { name: "取消", exact: true }).click());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await frame.locator(settings).click();
  assert.equal(await dialog.evaluate(node => node.getAnimations().length), 0);
  await backdrop();
  await dialog.waitFor({ state: "detached" });
});
