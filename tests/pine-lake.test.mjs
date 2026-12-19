import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { unzipSync } from "fflate";
import { JSDOM } from "jsdom";
import { parseTheme } from "../app/themes/parse.ts";
import { createSession, loadEngine } from "../app/themes/sandbox/engine.ts";

const zip = readFileSync("public/themes/pine-lake.zip");

test("松湖物语发布包与主题源码、图集和音乐一致", () => {
  const files = unzipSync(zip);
  const root = "themes/pine-lake";
  const paths = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name).replaceAll("\\", "/").slice(root.length + 1));
  assert.deepEqual(Object.keys(files).sort(), paths.sort());
  for (const path of paths) assert.ok(readFileSync(join(root, path)).equals(files[path]), path);
});

test("松湖物语跟随晴雨往返，手记、窗灯、积雪与河灯在沙盒内可用", async t => {
  global.document = new JSDOM("").window.document;
  process.env.MARKDOCK_THEME_CSS = "";
  const theme = await parseTheme(zip);
  const config = {
    permissions: theme.permissions, canvases: theme.canvases,
    viewport: { width: 1280, height: 720, scrollY: 0 },
    bookmarks: { bookmarks: 20, categories: 3, starred: 2, pinned: 0 },
    settings: { ...Object.fromEntries(theme.settings.map(s => [s.key, s.default])), "start-fast": true },
  };
  const vm = createSession(await loadEngine(), { type: "run", config, source: theme.script, modules: theme.modules });
  t.after(() => vm.dispose());
  let now = 0;
  const state = {};
  function send(name, value) {
    const reply = vm.execute(name ? { name, value } : undefined);
    assert.equal(reply.type, "complete", [name, now, reply.reason].join(" "));
    for (const change of reply.changes) state[change.key ?? change.id] = change.value;
    return reply;
  }
  function frames(count) {
    let result;
    for (let i = 0; i < count; i++) result = send("frame", now += 150);
    return result.draw;
  }
  const action = key => send("action", key);
  send();
  assert.equal(state.clock, "06:15");
  action("weather");
  action("next");
  action("next");
  frames(3);
  assert.equal(state.period, "out");
  assert.equal(state["picker-home"], "false");
  send("canvas", { index: 0, x: 196, y: 269, type: "pointerdown", buttons: 1, pointerType: "mouse" });
  frames(3);
  assert.match(state.activity, /喂鸭/);
  action("visit");
  action("call");
  frames(37);
  assert.equal(state["picker-home"], "true");
  assert.equal(state.called, "true");
  action("call");
  action("visit");
  frames(45);
  assert.equal(state["picker-home"], "false");
  action("weather");
  action("weather");
  frames(1);
  assert.match(state.activity, /回家/);
  assert.equal(state["picker-home"], "false");
  frames(29);
  assert.equal(state["angler-home"], "true");
  assert.equal(state["picker-home"], "true");
  action("visit");
  assert.ok(frames(1).some(c => c[2] === "assets/cabin.png"));
  assert.equal(state["stamp-rain"], "true");
  assert.match(state.indoors, /读书/);
  action("weather");
  frames(2);
  assert.match(state.indoors, /热茶/);
  const stamps = JSON.parse(action("dog").storage).stamps;
  assert.deepEqual(stamps, ["trail", "rain", "dog"]);
  send("bookmarks", { ...config.bookmarks, starred: 18 });
  assert.match(state.garland, /12 \/ 12/);
  action("visit");
  send("viewport", { width: 390, height: 844, scrollY: 0 });
  action("weather");
  assert.ok(frames(55).some(c => c[2] === "assets/frost-tall.png"));
  assert.equal(state["stamp-snow"], "true");
  assert.equal(state["angler-home"], "false");
  action("weather");
  action("weather");
  for (let i = 0; i < 4; i++) action("next");
  frames(5);
  assert.equal(state.period, "dusk");
  send("canvas", { index: 1, x: 204, y: 502, type: "pointerdown", buttons: 1, pointerType: "touch" });
  assert.equal(state["stamp-light"], "true");
  frames(2);
  action("next");
  frames(35);
  assert.equal(state.period, "night");
  assert.equal(state["picker-home"], "true");
});
