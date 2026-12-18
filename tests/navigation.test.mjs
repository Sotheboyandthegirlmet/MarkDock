import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { access, mkdtemp, rm, readFile } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";

test("首页、权限、图标缓存、排序与删除保护", { timeout: 30000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "markdock-"));
  const source = createServer((req, res) => {
    res.writeHead(200, { "content-type": "image/svg+xml" });
    res.end('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>');
  });
  source.listen(0, "127.0.0.1");
  await once(source, "listening");
  const origin = "http://127.0.0.1:" + source.address().port;
  const port = String(31000 + Math.floor(Math.random() * 10000));
  const base = "http://127.0.0.1:" + port;
  const password = randomUUID();
  const child = spawn(process.execPath, [".next/standalone/server.js"], {
    env: {
      ...process.env,
      ADMIN_PASSWORD: password,
      SEED_DEMO: "false",
      DATA_DIR: dir,
      PORT: port,
      HOSTNAME: "127.0.0.1",
    },
    stdio: "inherit",
  });
  t.after(async () => {
    source.close();
    if (child.exitCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  let page;
  for (let i = 0; i < 100 && !page; i++) {
    await delay(100);
    page = await fetch(base).catch(() => null);
  }
  assert.equal(page?.status, 200);
  const initial = await page.text();
  await access(join(dir, "markdock.db"));
  assert.match(initial, /<title>MarkDock · 我的书签<\/title>/);
  assert.match(initial, /<h1[^>]*>MarkDock<\/h1>/);
  assert.match(initial, /暂无书签/);
  assert.match(initial, /浮动导航/);
  assert.match(initial, /分类快速跳转/);
  assert.doesNotMatch(initial, /<aside\b/);
  let cookie = "";
  async function getIcons(ids, asCookie = cookie) {
    const res = await fetch(base + "/api/icons?ids=" + ids.join(","), {
      headers: { cookie: asCookie },
    });
    assert.equal(res.status, 200);
    return (await res.json()).icons;
  }
  async function waitForIcon(id, asCookie = cookie, timeout = 3000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const icon = (await getIcons([id], asCookie))[id];
      if (icon) return icon;
      await delay(25);
    }
    assert.fail("图标未在预期时间内保存");
  }
  async function post(action, values = {}, status = 200) {
    const res = await fetch(base + "/api", {
      method: "POST",
      headers: { "content-type": "application/json", "x-navigation": "1", cookie },
      body: JSON.stringify({ action, ...values }),
    });
    const data = await res.json();
    assert.equal(res.status, status, action + ": " + data.error);
    if (action === "login" && res.ok) cookie = res.headers.get("set-cookie").split(";")[0];
    return data;
  }
  async function saveSite(changes = {}, status = 200) {
    const form = new FormData();
    for (const [key, value] of Object.entries({
      name: "家庭导航",
      title: "",
      description: "家里的服务",
      ...changes,
    }))
      form.set(key, value);
    const res = await fetch(base + "/api", {
      method: "POST",
      headers: { "x-navigation": "1", cookie },
      body: form,
    });
    const data = await res.json();
    assert.equal(res.status, status, data.error);
    return data.site;
  }
  const themes = (method = "GET", id = "", body, headers = {}) => fetch(base + "/api/themes" + (id ? "?id=" + id : ""), {
    method, headers: { "x-navigation": "1", cookie, "content-type": "application/zip", ...headers }, body,
  });
  const zip = await readFile("public/themes/linear.zip");
  const id = createHash("sha256").update(zip).digest("hex");
  for (const response of [await themes(), await themes("GET", id), await themes("POST", "", zip), await themes("DELETE", id)])
    assert.equal(response.status, 401);
  await saveSite({}, 401);
  await post("category", {}, 401);
  await post("login", { password: "incorrect" }, 400);
  assert.equal((await post("login", { password })).admin, true);
  assert.equal((await themes("POST", "", zip, { "x-navigation": "" })).status, 403);
  assert.equal((await themes("POST", "", Buffer.from("bad"))).status, 400);
  assert.equal((await themes("POST", "", zip, { "content-type": "text/plain" })).status, 415);
  assert.equal((await themes("POST", "", zipSync({ "theme.json": strToU8('{"name":"foo","apiVersion":2}') }))).status, 400);
  const uploaded = await themes("POST", "", zip);
  assert.equal(uploaded.status, 201);
  const first = await uploaded.json();
  assert.equal(first.id, id);
  assert.equal(first.size, zip.length);
  assert.equal((await themes("POST", "", zip)).status, 200);
  assert.deepEqual(await (await themes()).json(), [first]);
  const another = zipSync({
    "theme.json": strToU8(JSON.stringify({ name: first.name, apiVersion: 2 })),
    "index.html": strToU8("<ls-search></ls-search><ls-groups><ls-category></ls-category><ls-bookmark></ls-bookmark></ls-groups><ls-dock></ls-dock>"),
    "style.css": strToU8(""),
  });
  const version = await (await themes("POST", "", another)).json();
  assert.notEqual(version.id, id);
  assert.equal((await (await themes()).json()).length, 2);
  const downloaded = await themes("GET", id);
  assert.match(downloaded.headers.get("cache-control"), /no-store/);
  assert.equal(downloaded.headers.get("content-type"), "application/zip");
  assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), zip);
  assert.equal((await themes("DELETE", version.id)).status, 200);
  assert.equal((await themes("GET", version.id)).status, 404);
  assert.deepEqual(await (await themes()).json(), [first]);
  await saveSite({ name: "   " }, 400);
  await saveSite({ logo: new Blob(["<svg/>"], { type: "image/png" }) }, 400);
  const image = await sharp({ create: { width: 32, height: 48, channels: 3, background: "red" } })
    .webp()
    .toBuffer();
  const saved = await saveSite({ logo: new Blob([image], { type: "image/webp" }) });
  const icon = await fetch(base + saved.logo);
  assert.equal(icon.headers.get("content-type"), "image/png");
  const png = await sharp(Buffer.from(await icon.arrayBuffer())).metadata();
  assert.equal(png.width, 128);
  assert.equal(png.height, 128);
  const custom = await (await fetch(base)).text();
  assert.match(custom, /<title>家庭导航 · 我的书签<\/title>/);
  assert.match(custom, /<meta name="description" content="家里的服务"/);
  assert.ok(custom.includes('rel="icon" href="' + saved.logo + '"'));
  assert.match(custom, /<h1[^>]*>家庭导航<\/h1>/);
  const emptyLogo = new File([], "", { type: "application/octet-stream" });
  assert.equal((await saveSite({ title: "常用服务", logo: emptyLogo })).logo, saved.logo);
  assert.match(await (await fetch(base)).text(), /<title>常用服务<\/title>/);
  assert.equal((await saveSite({ resetLogo: "1", logo: emptyLogo })).logo, "/icon.svg");
  assert.equal((await fetch(base + saved.logo)).status, 404);
  const c = await post("category", { name: "测试", symbol: "文件" });
  const category = c.categories[0].id;
  await post("category", { name: "其他", symbol: "网络" });
  assert.equal((await post("sort", { order: [2, 1] })).categories[0].id, 2);
  const item = { category, name: "公开示例", url: origin + "/public", description: "测试", access: "public" };
  await post("bookmark", { ...item, url: "javascript:void(0)" }, 400);
  const a = await post("bookmark", item);
  assert.equal(typeof a.savedBookmarkId, "number");
  assert.equal(a.bookmarks[0].icon, null);
  assert.match(await waitForIcon(a.savedBookmarkId), /^data:image\/svg/);
  await post("bookmark", { ...item, name: "仅自己可见", access: "private", url: origin + "/private-page" });
  const locked = await post("bookmark", {
    ...item,
    name: "加锁",
    access: "password",
    password: "demo_123",
    url: origin + "/protected-target",
    description: "保密描述",
  });
  assert.equal(locked.bookmarks[2].url, null);
  assert.equal((await post("star", { id: 1 })).bookmarks[0].starred, 1);
  await post("sort", { category, order: [1, 1, 3] }, 400);
  assert.deepEqual(
    (await post("sort", { category, order: [3, 2, 1] })).bookmarks.map((b) => b.id),
    [3, 2, 1],
  );
  await post("deleteCategory", { id: category }, 400);
  const ids = (data) => data.bookmarks.map((b) => b.id);
  assert.deepEqual(ids(await post("pin", { id: 2 })), [2, 3, 1]);
  await post("sort", { category, order: [1, 2, 3] }, 400);
  assert.deepEqual(ids(await post("sort", { category, order: [1, 3] })), [2, 1, 3]);
  assert.deepEqual(ids(await post("pin", { id: 2 })), [1, 2, 3]);
  await post("pin", { id: 3 });
  await post("pin", { id: 1 });
  await post("sort", { category: 0, order: [2, 1] }, 400);
  const sorted = await post("sort", { category: 0, order: [3, 1] });
  assert.deepEqual(ids(sorted), [3, 1, 2]);
  assert.equal(sorted.bookmarks[0].url, null);
  await post("pin", { id: 2 });
  const html = await (await fetch(base)).text();
  assert.match(html, /置顶书签/);
  assert.ok(html.indexOf("加锁") < html.indexOf("公开示例"));
  assert.match(html, /公开示例/);
  assert.doesNotMatch(html, /仅自己可见|private-page|protected-target|保密描述|demo_123/);
  assert.match(await (await fetch(base, { headers: { cookie } })).text(), /仅自己可见/);
  const guest = await post("logout");
  assert.equal(guest.bookmarks.length, 2);
  assert.equal((await themes("GET", id)).status, 401);
  await post("pin", { id: 1 }, 401);
  await post("deleteBookmark", { id: 1 }, 401);
  await post("unlock", { id: 3, password: "wrong" }, 400);
  assert.equal((await post("unlock", { id: 3, password: "demo_123" })).url, origin + "/protected-target");
});
