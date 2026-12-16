import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { activeIconWatches, mergeIcons, watchSavedIcon } from "../app/iconWatch.ts";

function bookmark(overrides = {}) {
  return {
    id: 1,
    category: 1,
    name: "示例",
    description: "",
    url: "https://example.test/",
    icon: null,
    access: "public",
    starred: 0,
    pin: null,
    ...overrides,
  };
}

test("客户端图标监听只合并仍匹配的书签", () => {
  const saved = bookmark({ icon: null, url: "https://a.test/page" });
  assert.deepEqual(watchSavedIcon(saved), { url: "https://a.test/page" });
  assert.equal(watchSavedIcon(bookmark({ icon: "data:image/png;base64,AA==" })), null);
  assert.equal(watchSavedIcon(bookmark({ url: null, access: "password" })), null);

  const watch = {
    1: { url: "https://a.test/page" },
    2: { url: "https://b.test/page" },
    3: { url: "https://c.test/page" },
  };
  const list = [
    bookmark({ id: 1, url: "https://a.test/new-page" }),
    bookmark({ id: 2, url: "https://b.test/page" }),
    bookmark({ id: 4, url: "https://c.test/page", icon: "data:image/svg+xml;base64,AA==" }),
  ];
  assert.deepEqual(Object.keys(activeIconWatches(watch, list)), ["2"]);

  const icons = {
    2: "data:image/svg+xml;base64,MQ==",
    4: "data:image/svg+xml;base64,Mg==",
    3: "data:image/svg+xml;base64,Mw==",
  };
  const merged = mergeIcons(list, icons, watch);
  assert.deepEqual(
    merged?.map((b) => [b.id, b.icon]),
    [
      [1, null],
      [2, "data:image/svg+xml;base64,MQ=="],
      [4, "data:image/svg+xml;base64,AA=="],
    ],
  );
  assert.equal(mergeIcons(list, { 3: icons[3] }, watch), null);
});

async function startSource({ marker = "", wait = 0, hang = false } = {}) {
  const stats = { icons: 0, total: 0 };
  const timers = new Set();
  const server = createServer((req, res) => {
    stats.total++;
    if (req.url === "/favicon.ico") stats.icons++;
    if (hang) return;
    const respond = () => {
      if (res.destroyed) return;
      res.writeHead(200, { "content-type": "image/svg+xml" });
      res.end(
        `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><title>${marker}</title></svg>`,
      );
    };
    if (wait) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        respond();
      }, wait);
      timers.add(timer);
    } else respond();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    stats,
    async close() {
      for (const timer of timers) clearTimeout(timer);
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

test("书签保存不等待图标，后台持久化并正确处理编辑、删除和可见性", { timeout: 40000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "markdock-icons-"));
  const sources = [];
  const source = async (options) => {
    const s = await startSource(options);
    sources.push(s);
    return s;
  };
  const port = String(32000 + Math.floor(Math.random() * 8000));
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
    for (const s of sources) await s.close();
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
  let cookie = "";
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
  async function getIcons(ids, asCookie = cookie) {
    const res = await fetch(base + "/api/icons?ids=" + ids.join(","), {
      headers: { cookie: asCookie },
    });
    assert.equal(res.status, 200);
    return (await res.json()).icons;
  }
  async function waitForIcon(id, { asCookie = cookie, timeout = 3500 } = {}) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const icon = (await getIcons([id], asCookie))[id];
      if (icon) return icon;
      await delay(25);
    }
    assert.fail("图标未在预期时间内保存");
  }
  await post("login", { password });
  const category = (await post("category", { name: "图标测试", symbol: "文件" })).categories[0].id;
  const baseItem = { category, description: "", access: "public" };

  await t.test("慢站保存立即返回，图标随后持久化", async () => {
    const slow = await source({ marker: "slow-icon", wait: 1200 });
    const started = performance.now();
    const saved = await post("bookmark", {
      ...baseItem,
      name: "慢站书签",
      url: slow.origin + "/page",
    });
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 700, `保存耗时 ${elapsed.toFixed(0)}ms，被图标请求拖住了`);
    const id = saved.savedBookmarkId;
    const item = saved.bookmarks.find((b) => b.id === id);
    assert.equal(item.icon, null);
    assert.equal(item.url, slow.origin + "/page");
    assert.equal((await getIcons([id]))[id], undefined);
    const icon = await waitForIcon(id);
    assert.match(icon, /^data:image\/svg\+xml;base64,/);
    assert.match(Buffer.from(icon.split(",")[1], "base64").toString(), /slow-icon/);
    assert.equal((await getIcons([id]))[id], icon);
  });

  await t.test("图标超时后保留书签并以首字母回退", async () => {
    const hang = await source({ hang: true });
    const started = performance.now();
    const saved = await post("bookmark", {
      ...baseItem,
      name: "超时站点",
      url: hang.origin + "/",
    });
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 700, `保存耗时 ${elapsed.toFixed(0)}ms，被图标请求拖住了`);
    const id = saved.savedBookmarkId;
    assert.equal(saved.bookmarks.find((b) => b.id === id).icon, null);
    await delay(3300);
    assert.equal((await getIcons([id]))[id], undefined);
    const board = await post("star", { id });
    const item = board.bookmarks.find((b) => b.id === id);
    assert.ok(item);
    assert.equal(item.icon, null);
    assert.equal(item.name, "超时站点");
  });

  await t.test("等待期间编辑或删除书签不会写回过期图标", async () => {
    const slow = await source({ marker: "stale-icon", wait: 800 });
    const fast = await source({ marker: "fresh-icon" });
    const saved = await post("bookmark", {
      ...baseItem,
      name: "待编辑书签",
      url: slow.origin + "/old",
    });
    const id = saved.savedBookmarkId;
    const edited = await post("bookmark", {
      ...baseItem,
      id,
      name: "已编辑书签",
      url: fast.origin + "/new",
    });
    assert.equal(edited.savedBookmarkId, id);
    assert.equal(edited.bookmarks.find((b) => b.id === id).icon, null);
    const fresh = await waitForIcon(id);
    assert.match(Buffer.from(fresh.split(",")[1], "base64").toString(), /fresh-icon/);
    await delay(1000);
    assert.ok(slow.stats.icons >= 1, "旧图标任务没有执行");
    const current = (await getIcons([id]))[id];
    assert.equal(current, fresh);
    assert.doesNotMatch(Buffer.from(current.split(",")[1], "base64").toString(), /stale-icon/);

    const doomed = await post("bookmark", {
      ...baseItem,
      name: "待删除书签",
      url: slow.origin + "/doomed",
    });
    const doomedId = doomed.savedBookmarkId;
    assert.equal(typeof doomedId, "number");
    assert.notEqual(doomedId, id);
    const removed = await post("deleteBookmark", { id: doomedId });
    assert.ok(!removed.bookmarks.some((b) => b.id === doomedId));
    await delay(1000);
    assert.equal((await getIcons([doomedId]))[doomedId], undefined);
    const board = await post("star", { id });
    assert.ok(!board.bookmarks.some((b) => b.id === doomedId));
    assert.equal((await fetch(base)).status, 200);
  });

  await t.test("同源编辑复用图标，换域后重新获取", async () => {
    const reuse = await source({ marker: "reuse-icon" });
    const other = await source({ marker: "new-origin-icon" });
    const saved = await post("bookmark", {
      ...baseItem,
      name: "复用书签",
      url: reuse.origin + "/page",
    });
    const id = saved.savedBookmarkId;
    const firstIcon = await waitForIcon(id);
    assert.match(Buffer.from(firstIcon.split(",")[1], "base64").toString(), /reuse-icon/);
    const hitsBefore = reuse.stats.icons;

    const renamed = await post("bookmark", {
      ...baseItem,
      id,
      name: "复用书签改名",
      url: reuse.origin + "/page",
    });
    assert.equal(renamed.bookmarks.find((b) => b.id === id).icon, firstIcon);
    const movedSameOrigin = await post("bookmark", {
      ...baseItem,
      id,
      name: "复用书签改名",
      url: reuse.origin + "/other-page",
    });
    assert.equal(movedSameOrigin.bookmarks.find((b) => b.id === id).icon, firstIcon);
    await delay(150);
    assert.equal(reuse.stats.icons, hitsBefore);

    const changedOrigin = await post("bookmark", {
      ...baseItem,
      id,
      name: "换域书签",
      url: other.origin + "/page",
    });
    assert.equal(changedOrigin.bookmarks.find((b) => b.id === id).icon, null);
    const secondIcon = await waitForIcon(id);
    assert.match(Buffer.from(secondIcon.split(",")[1], "base64").toString(), /new-origin-icon/);
  });

  await t.test("图标查询遵守公开、私有和密码可见性", async () => {
    const visible = await source({ marker: "visible-icon" });
    const publicItem = await post("bookmark", {
      ...baseItem,
      name: "公开图标",
      url: visible.origin + "/public",
    });
    const privateItem = await post("bookmark", {
      ...baseItem,
      name: "私有图标",
      access: "private",
      url: visible.origin + "/private",
    });
    const lockedItem = await post("bookmark", {
      ...baseItem,
      name: "密码图标",
      access: "password",
      password: "demo_123",
      url: visible.origin + "/protected",
    });
    const publicId = publicItem.savedBookmarkId;
    const privateId = privateItem.savedBookmarkId;
    const lockedId = lockedItem.savedBookmarkId;
    const publicIcon = await waitForIcon(publicId);
    const privateIcon = await waitForIcon(privateId);
    assert.match(Buffer.from(publicIcon.split(",")[1], "base64").toString(), /visible-icon/);
    assert.match(Buffer.from(privateIcon.split(",")[1], "base64").toString(), /visible-icon/);

    const admin = await getIcons([publicId, privateId, lockedId]);
    assert.equal(admin[publicId], publicIcon);
    assert.equal(admin[privateId], privateIcon);
    assert.equal(admin[lockedId], undefined);
    const guest = await getIcons([publicId, privateId, lockedId], "");
    assert.equal(guest[publicId], publicIcon);
    assert.equal(guest[privateId], undefined);
    assert.equal(guest[lockedId], undefined);
    assert.deepEqual(await getIcons(["0,-1,abc,99999"]), {});
  });
});
