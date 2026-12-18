// Run after npm run build, with local Chrome or MARKDOCK_BROWSER=msedge.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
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

function theme(source) {
  const files = unzipSync(readFileSync("public/themes/pixel.zip"));
  const meta = JSON.parse(new TextDecoder().decode(files["theme.json"]));
  meta.apiVersion = 3;
  meta.name = "沙盒测试";
  meta.script = { entry: "theme.js" };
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
