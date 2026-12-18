// Run after npm run build, with local Chrome or MARKDOCK_BROWSER=msedge.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import { chromium } from "playwright-core";
import { strToU8, unzipSync, zipSync } from "fflate";

async function startStandalone(t) {
  // Same three inputs as the Docker runtime stage, with a fresh SQLite directory.
  const root = mkdtempSync(resolve(".next", "sandbox-test-"));
  let server;
  t.after(async () => {
    if (server && server.exitCode === null && !server.signalCode) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
    rmSync(root, { recursive: true, maxRetries: 3 });
  });
  cpSync(".next/standalone", root, { recursive: true });
  cpSync(".next/static", resolve(root, ".next/static"), { recursive: true });
  cpSync("public", resolve(root, "public"), { recursive: true });
  const host = "127.0.0.1";
  const socket = createServer().listen(0, host);
  await once(socket, "listening");
  const port = socket.address().port;
  socket.close();
  await once(socket, "close");
  server = spawn(process.execPath, ["server.js"], {
    cwd: root, windowsHide: true, stdio: "inherit",
    env: { ...process.env, HOSTNAME: host, PORT: String(port), DATA_DIR: resolve(root, "test-data"), SEED_DEMO: "true" },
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

function theme(source, permissions = [], markup = "") {
  const files = unzipSync(readFileSync("public/themes/pixel.zip"));
  const meta = JSON.parse(new TextDecoder().decode(files["theme.json"]));
  meta.apiVersion = 3;
  meta.name = "沙盒测试";
  meta.script = { entry: "theme.js", permissions };
  if (markup) files["index.html"] = strToU8(markup + new TextDecoder().decode(files["index.html"]));
  files["theme.json"] = strToU8(JSON.stringify(meta));
  files["theme.js"] = strToU8(source);
  return { name: "v3.zip", mimeType: "application/zip", buffer: Buffer.from(zipSync(files)) };
}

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
  const settings = '[data-action="settings"]';
  await page.goto(origin);
  await page.locator(settings).click();
  await page.getByLabel("导入主题 ZIP").setInputFiles("public/themes/pixel.zip");
  await frame.locator(".ls-open").first().waitFor();
  await page.getByText("取消预览", { exact: true }).click();
  await page.locator(settings).click();
  assert.equal(workers.length, 0);
  await Promise.all([ready(), upload('if (typeof fetch !== "undefined" || typeof document !== "undefined") throw 1; console.log("ready")')]);
  assert.equal(await page.locator("iframe.themeFrame").getAttribute("sandbox"), "allow-same-origin");
  await page.getByText("应用主题", { exact: true }).click();
  await page.locator(".previewBar").waitFor({ state: "detached" });
  assert.equal(workers.length, 1);
  await Promise.all([ready(), page.reload()]);
  await frame.locator(settings).click();
  await upload("while (true) {}");
  await page.locator('.previewBar [role="alert"]').filter({ hasText: /超时/ }).waitFor();
  await frame.locator("input").first().fill("GitHub");
  await frame.locator(".ls-open").first().waitFor();
  await Promise.all([ready(), page.getByText("取消预览", { exact: true }).click()]);
  assert.equal(workers.length, 4);
  await page.goto(origin + "/?safe=1");
  await page.locator(settings).click();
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
  const settings = '[data-action="settings"]';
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
  await page.locator(settings).click();
  await upload();
  await count(0);
  await button.click();
  await count(1);
  assert.equal(await value.innerText(), "<b>1</b>");
  assert.equal(await value.locator("b").count(), 0);
  assert.equal(await value.getAttribute("class"), "active");
  assert.equal(await value.evaluate((el) => el.style.getPropertyValue("--theme-accent")), "#eee");
  await page.getByText("取消预览", { exact: true }).click();
  await page.locator(settings).click();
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
  await toggle.uncheck();
  assert.equal(await value.innerText(), "静态");
  assert.ok(await button.isDisabled());
  assert.equal(await frame.locator(".ls-page").evaluate((el) => el.style.getPropertyValue("--theme-scale")), "");
  await page.reload();
  await value.waitFor();
  assert.equal(workers.length, 3);
  await frame.locator(settings).click();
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
  const settings = '[data-action="settings"]';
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
  await page.locator(settings).click();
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
  await frame.locator(settings).click();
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

test("点击遮罩、关闭、取消和 Escape 都保留弹窗及遮罩的退场动画，减少动态效果立即关闭", async (t) => {
  const origin = await testOrigin(t);
  const browser = await chromium.launch({ channel: process.env.MARKDOCK_BROWSER || "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "no-preference" });
  page.setDefaultTimeout(5000);
  await page.goto(origin);
  const settings = '[data-action="settings"]';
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
  await page.locator(settings).click();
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
