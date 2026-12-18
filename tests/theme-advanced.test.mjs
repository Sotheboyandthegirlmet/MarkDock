import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { loadEngine, createSession } from "../app/themes/sandbox/engine.ts";
import { isEvent, isReply, isRun, moduleBytes, validModules } from "../app/themes/sandbox/protocol.ts";
import { restoreScript } from "../app/themes/sandbox/script.ts";
import { parseSettings, settingValues } from "../app/themes/sandbox/settings.ts";
import { createScriptView } from "../app/themes/sandbox/view.ts";
import { mediaControls } from "../app/themes/sandbox/media.ts";

const engine = await loadEngine();
const config = { permissions: ["events", "ui", "media"], viewport: { width: 320, height: 240, scrollY: 0 } };
function session(t, source, options = {}) {
  const vm = createSession(engine, { type: "run", source, config, ...options });
  t.after(() => vm.dispose());
  return vm;
}

const fields = [
  { key: "on", label: "启用", type: "switch", default: false },
  { key: "size", label: "尺寸", type: "slider", min: 0, max: 2, step: 0.1, default: 0.3 },
  { key: "color", label: "颜色", type: "color", default: "#ff9966" },
];
const manifest = { name: "高级交互", apiVersion: 3, script: { entry: "theme.js" }, settings: fields };
const pack = (meta, files) => zipSync({ "theme.json": strToU8(JSON.stringify(meta)), ...files });

test("包内模块支持相对导入、单次求值与共享 SDK，无法加载外部、裸名、上级或缺失文件", t => {
  const modules = {
    "scripts/a.js": "import { n } from './b.js'; export const double = n * 2;",
    "scripts/b.js": "console.log('init'); export const n = 5;",
  };
  const vm = session(t, `
    import { double } from "./scripts/a.js";
    import { n } from "./scripts/b.js";
    MarkDock.on("ready", () => console.log(String(double + n)));
  `, { modules });
  assert.deepEqual(vm.execute().logs, ["init", "15"]);
  assert.ok(vm.memory() > 0);
  for (const name of ["./scripts/missing.js", "node:fs", "/scripts/a.js", "./scripts/../theme.js",
    "https://example.org/x.js", "scripts/a.js", "./scripts/a.js?q=1"]) {
    assert.equal(session(t, "import " + JSON.stringify(name), { modules }).execute().type, "failed", name);
  }
  const invalid = { "scripts/a.js": "import '../theme.js'" };
  assert.equal(session(t, "import './scripts/a.js'", { modules: invalid }).execute().type, "failed");
  assert.equal(isRun({ type: "run", source: "", config, modules: { "other.js": "42" } }), false);
  assert.equal(validModules({ "scripts/a.js": "a\0" }), false);
  assert.equal(validModules(Object.fromEntries(Array.from({ length: 17 }, (_, i) => ["scripts/" + i + ".js", ""]))), false);
  assert.equal(validModules(Object.fromEntries(Array.from({ length: 5 }, (_, i) => ["scripts/" + i + ".js",
    "x".repeat(moduleBytes / 4)]))), false);
  assert.throws(() => restoreScript(pack({ ...manifest, script: undefined }, { "scripts/a.js": strToU8("42") })));
});

test("设置按清单校验，损坏的持久值单独回退，批量变化使用同一快照并允许退订", t => {
  const restored = restoreScript(pack(manifest, { "theme.js": strToU8("42") }));
  assert.match(restored.storageId, /^[0-9a-f]{64}$/);
  const initial = settingValues(restored.settings, '{"size":1.2,"other":true,"on":"false","color":"url(x)"}');
  assert.deepEqual(initial, { on: false, size: 1.2, color: "#ff9966" });
  assert.equal(settingValues(fields, "{").size, 0.3);
  for (const bad of [null, {}, fields.concat(fields), [{ ...fields[1], step: 0 }], [{ ...fields[1], default: 0.05 }],
    [{ ...fields[0], type: "text" }], [{ ...fields[0], key: "__proto__" }], [{ ...fields[0], script: "bad" }],
    [{ ...fields[2], default: "#fff" }]]) assert.throws(() => parseSettings(bad));
  const { execute } = session(t, `
    const { settings } = MarkDock;
    console.log(String(settings.get("size")));
    const off = settings.onChange("on", value => { console.log(value + ":" + settings.get("color")); off(); });
    settings.onChange("size", n => console.log(String(n)));
  `, { config: { permissions: [], settings: initial } });
  assert.deepEqual(execute().logs, ["1.2"]);
  const event = { name: "settings", value: { ...initial, on: true, color: "#111111" } };
  assert.ok(isEvent(event, []));
  assert.deepEqual(execute(event).logs, ["true:#111111"]);
  assert.deepEqual(execute({ name: "settings", value: initial }).logs, []);
  assert.equal(isEvent({ name: "settings", value: { attr: "<tag>" } }, []), false);
});

test("定时器到期只触发一次，取消和数量限制生效，UI 动画不依赖画布", t => {
  const { execute } = session(t, `
    const id = setInterval(() => console.log("repeat"), 40);
    const cancel = setTimeout(() => { throw 1 });
    clearTimeout(cancel);
    MarkDock.timer.setTimeout(n => { console.log(n); clearInterval(id) }, 10000, "end");
    MarkDock.animation.tween(100, p => MarkDock.state.set("progress", p));
  `);
  const start = execute();
  assert.equal(start.timers.count, 2);
  assert.deepEqual(start.watch, ["frame"]);
  for (const [value, progress] of [[10, "0"], [60, "0.5"], [110, "1"]]) {
    const result = execute({ name: "frame", value });
    assert.equal(result.changes[0].value, progress);
    if (value === 110) assert.deepEqual(result.watch, []);
  }
  assert.deepEqual(execute({ name: "timer", value: start.timers.due }).logs, ["repeat"]);
  const end = execute({ name: "timer", value: start.timers.due + 60000 });
  assert.deepEqual(end.logs, ["repeat", "end"]);
  assert.equal(end.timers, undefined);
  assert.equal(session(t, "for(let i=0; i<33; i++) setInterval(()=>{},10)").execute().type, "failed");
  assert.equal(isEvent({ name: "timer", value: 42 }, []), false);
  assert.deepEqual(session(t, "console.log([typeof setInterval,typeof MarkDock.video,typeof MarkDock.animation].join())",
    { config: { permissions: [] } }).execute().logs, ["undefined,undefined,undefined"]);
});

test("动态子元素只能挂到声明目标，受数量与类型限制，删除和停止清除覆盖", t => {
  const { execute } = session(t, `
    MarkDock.ui.create("area", "hello", "button", "<b>hello</b>");
    MarkDock.ui.addClass("hello", "large");
    MarkDock.on("action:hello", () => MarkDock.ui.remove("hello"));
  `);
  const view = createScriptView(new Set(["area"]));
  const result = execute();
  const [create] = result.changes;
  assert.equal(isReply(result, ["ui"]), false);
  view.apply({}, result.changes);
  assert.equal(view.read("hello").text, "<b>hello</b>");
  assert.equal(view.read("area").children[0].tag, "button");
  assert.throws(() => view.apply({}, [create]));
  assert.throws(() => view.apply({}, [{ ...create, id: "test", parent: "hello" }]));
  view.apply({}, execute({ name: "action", value: "hello" }).changes);
  assert.equal(view.read("hello"), undefined);
  for (let i = 0; i < 64; i++) view.apply({}, [{ ...create, id: "n" + i }]);
  assert.throws(() => view.apply({}, [create]));
  view.reset({});
  assert.equal(view.read("area"), undefined);
  for (const tag of ["script", "a", "iframe", "input"]) {
    assert.equal(isReply({ ...result, changes: [{ ...create, tag }] }, config.permissions), false);
  }
});

test("媒体命令需要单独权限，播放绑定实际事件，拒绝跨批次复用及超范围参数", t => {
  const result = session(t, 'MarkDock.audio.play("song"); MarkDock.video.seek("film", 6)').execute();
  assert.equal(isReply(result, ["events"]), false);
  const [play] = result.changes;
  for (const bad of [{ id: "x,y" }, { command: "src" }, { command: "volume", value: 2 }, { value: -1 }]) {
    assert.equal(isReply({ ...result, changes: [{ ...play, ...bad }] }, config.permissions), false);
  }
  let played = 0, paused = 0;
  const song = { volume: 0.9, play: async () => { played++; }, pause() { paused++; } };
  const controls = mediaControls({ querySelector: selector => selector === "audio#song" ? song : null });
  global.document = { hidden: false };
  t.after(() => { delete global.document; });
  const event = { name: "action", value: "sound" };
  controls.authorize(event);
  controls.apply([play], { ...event });
  assert.equal(played, 0);
  controls.apply([play, play, { ...play, command: "volume", value: 0.4 }], event);
  assert.equal(played, 1);
  assert.equal(song.volume, 0.4);
  controls.reset();
  assert.equal(paused, 1);
  assert.equal(song.volume, 0.9);
});
