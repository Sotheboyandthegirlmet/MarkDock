import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine, createSession } from "../app/themes/sandbox/engine.ts";
import { eventMs, executionMs, isRun, isReply, logLength, maxLogs, scriptBytes, storageBytes, validStorage } from "../app/themes/sandbox/protocol.ts";
import { runScript } from "../app/themes/sandbox/runtime.ts";
import { scriptStorage } from "../app/themes/sandbox/storage.ts";

const engine = await loadEngine();
const config = { permissions: [] };
const complete = (logs = []) => ({ type: "complete", changes: [], watch: [], logs });
function run(source) {
  const session = createSession(engine, { type: "run", source, config });
  try { return session.execute(); } finally { session.dispose(); }
}

test("每次创建独立 QuickJS 环境，只有有限的日志输出，微任务可在本次初始化内完成", () => {
  const result = run(`
    for (const name of ["window", "document", "fetch", "XMLHttpRequest", "WebSocket", "Worker",
      "postMessage", "importScripts", "localStorage", "indexedDB", "process", "require"]) {
      if (name in globalThis) throw new Error(name);
    }
    if (MarkDock.storage || MarkDock.ui || MarkDock.bookmarks || MarkDock.appearance || MarkDock.viewport) throw 1;
    globalThis.saved = 42;
    console.log({ toString() { throw 1 } });
    console.log(String(saved));
    Promise.resolve().then(() => console.log("done"));
  `);
  assert.deepEqual(result, complete(["42", "done"]));
  assert.deepEqual(run('console.log(typeof saved)'), complete(["undefined"]));
  const logs = run('console.log("x".repeat(257)); for(let i=0; i<100; i++) console.log(String(i))').logs;
  assert.equal(logs.length, maxLogs);
  assert.equal(logs[0], "0");
});

test("语法、异常、模块加载、栈、内存和微任务超限不会污染下一次运行", () => {
  for (const source of [
    "const =", "throw new Error('bad')", "throw { get message() { throw 1 } }",
    "import 'other.js'", "import('./other.js')", "Promise.reject(1)", "new Promise(()=>{})",
    "function f(){f()} f()", "new ArrayBuffer(32 * 1024 * 1024)",
    "Promise.resolve().then(function next(){ Promise.resolve().then(next) })",
  ]) assert.deepEqual(run(source), { type: "failed", reason: "script" }, source);
  assert.deepEqual(run("while(true){}"), { type: "failed", reason: "timeout" });
  assert.deepEqual(run("42"), complete());
});

test("通信只接受合法消息，按 UTF-8 字节限制源码", () => {
  assert.ok(isRun({ type: "run", source: "x".repeat(scriptBytes), config }));
  assert.ok(isReply(complete(["ok"])));
  assert.equal(isRun({ type: "run", source: "x", config: { permissions: [], storage: "{}" } }), false);
  assert.equal(isRun({ type: "run", source: "x", config: { ...all, bookmarks: { ...all.bookmarks, url: "hidden" } } }), false);
  for (const value of [null, {}, [], "run", { type: "run", source: 1 }, { type: "run", source: "\0" },
    { type: "run", source: "字".repeat(scriptBytes / 2) }, { type: "failed", reason: "other" },
    { type: "complete", logs: [{}] }, { type: "complete", logs: Array(maxLogs + 1).fill("") },
    { type: "complete", logs: ["x".repeat(logLength + 1)] }]) {
    assert.equal(isRun({ config, ...value }), false);
    assert.equal(isReply({ changes: [], watch: [], ...value }), false);
  }
});

function mockWorkers(t) {
  const workers = [];
  const original = globalThis.Worker;
  globalThis.Worker = class {
    calls = [];
    terminated = 0;
    constructor() { workers.push(this); }
    postMessage(message) { this.calls.push(message); }
    terminate() { this.terminated++; }
    reply(data) { return this.onmessage({ data }); }
  };
  t.after(() => {
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
  return workers;
}

test("Worker 先就绪再接收唯一入口，宿主超时强制终止，取消和迟到消息不产生副作用", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const workers = mockWorkers(t);
  const results = [];
  const start = () => runScript("42", config, (result) => results.push(result));
  const { stop } = start();
  assert.deepEqual(workers[0].calls, []);
  workers[0].reply({ type: "ready" });
  assert.deepEqual(workers[0].calls, [{ type: "run", source: "42", config }]);
  t.mock.timers.tick(executionMs + 250);
  workers[0].reply(complete());
  stop();
  start().stop();
  workers[1].reply({ type: "ready" });
  assert.deepEqual(workers[1].calls, []);
  assert.deepEqual(results, [{ type: "failed", reason: "timeout" }]);
  for (const reply of [complete(), { type: "other" }, null]) {
    start();
    workers.at(-1).reply(reply);
  }
  start();
  t.mock.timers.tick(10_000);
  assert.equal(results.length, 5);
  assert.ok(results.slice(1).every((r) => r.reason === "unavailable"));
  assert.ok(workers.every((worker) => worker.terminated === 1));
});

const all = {
  permissions: ["events", "ui", "appearance", "bookmarks", "storage"],
  viewport: { width: 640, height: 480, scrollY: 0 },
  appearance: { dark: false, accent: "#ffffff", layout: "grid" },
  bookmarks: { bookmarks: 4, categories: 2, starred: 1, pinned: 0 },
  storage: '{"count":5}',
};
function startSession(t, source) {
  const session = createSession(engine, { type: "run", source, config: all });
  t.after(() => session.dispose());
  return session.execute;
}

test("就绪、事件、状态订阅、元素和独立存储共用一个 VM，切换可见性和销毁各调用一次", (t) => {
  const execute = startSession(t, `
    const { on, events, ui, state, storage, bookmarks } = MarkDock;
    const stop = on("ready", () => { throw 1 });
    stop();
    events.once("increment", n => console.log(String(n)));
    state.subscribe("count", n => ui.setText("value", n));
    on("ready", async () => {
      state.set("count", await storage.get("count"));
      console.log([bookmarks.count(), bookmarks.categories(), MarkDock.viewport.width].join(","));
    });
    on("action:next", async () => {
      const n = state.get("count") + 1;
      await events.emit("increment", n);
      storage.set("count", n);
      state.set("count", n);
    });
    on("appearance", () => console.log(String(MarkDock.appearance.dark)));
    on("bookmarks", () => console.log(String(bookmarks.stats().starred)));
    for (const name of ["suspend", "resume", "dispose"]) on(name, () => console.log(name));
  `);
  const changes = (value) => [
    { op: "state", key: "count", value }, { op: "text", id: "value", value },
  ];
  assert.deepEqual(execute(), { ...complete(["4,2,640"]), changes: changes("5") });
  assert.deepEqual(execute({ name: "action", value: "next" }), {
    ...complete(["6"]), changes: changes("6"), storage: '{"count":6}',
  });
  assert.deepEqual(execute({ name: "action", value: "next" }).logs, []);
  assert.deepEqual(execute({ name: "appearance", value: { ...all.appearance, dark: true } }).logs, ["true"]);
  assert.deepEqual(execute({ name: "bookmarks", value: { ...all.bookmarks, starred: 3 } }).logs, ["3"]);
  for (const name of ["suspend", "resume", "dispose"]) assert.deepEqual(execute({ name }), complete([name]));
});

test("每个事件重新限时，异步错误、非法更新和过多更新均丢弃整个批次", (t) => {
  for (const code of [
    "throw Error()", "return Promise.reject(1)", "return new Promise(()=>{})",
    'MarkDock.style.set("--accent", "red")', 'MarkDock.style.set("--theme-bg", "url(x)")',
    'MarkDock.ui.setText("bad id", "x")', 'MarkDock.ui.addClass("a","ls-open")',
    'for(let i=0;i<65;i++) MarkDock.state.set("a",i)',
    'MarkDock.storage.set("a","x".repeat(262144))',
  ]) {
    const execute = startSession(t, 'MarkDock.on("time", async () => { MarkDock.state.set("count",1); ' + code + ' })');
    assert.deepEqual(execute().watch, ["time"]);
    assert.equal(execute({ name: "time", value: 1 }).type, "failed", code);
  }
  const loop = startSession(t, 'MarkDock.on("time", () => { while(true){} })');
  loop();
  assert.deepEqual(loop({ name: "time", value: 2 }), { type: "failed", reason: "timeout" });
});

test("独立存储按包分区，取消不落盘，应用后支持清空和 UTF-8 配额", () => {
  const map = new Map([["markdock", "unrelated"]]);
  const store = { getItem: (k) => map.get(k), setItem: (k,v) => map.set(k,v), removeItem: (k) => map.delete(k) };
  const read = (id) => scriptStorage(id, true, store);
  read("a").update('{"n":1}');
  assert.equal(read("a").initial, "{}");
  const preview = read("a");
  preview.update('{"n":2}');
  preview.apply();
  assert.equal(read("a").initial, '{"n":2}');
  assert.equal(read("b").initial, "{}");
  assert.equal(validStorage(JSON.stringify({ n: "字".repeat(100000) })), false);
  assert.equal(validStorage('{"__proto__":1}'), false);
  preview.update("{}");
  assert.deepEqual([...map], [["markdock", "unrelated"]]);
});

test("宿主限流并重验权限，销毁时不应用迟到结果", (t) => {
  const workers = mockWorkers(t);
  const results = [];
  const { send, stop } = runScript("42", all, (r) => results.push(r));
  const worker = workers[0];
  worker.reply({ type: "ready" });
  for (let i = 1; i <= 100; i++) send({ name: "time", value: i });
  send({ name: "action", value: "click" });
  assert.equal(worker.calls.length, 1);
  worker.reply(complete());
  worker.reply(complete());
  worker.reply(complete());
  stop();
  assert.deepEqual(worker.calls.slice(1), [
    { name: "time", value: 100 }, { name: "action", value: "click" }, { name: "dispose" },
  ]);
  worker.reply(complete(["late"]));
  assert.equal(worker.terminated, 1);
  assert.equal(results.length, 3);
  for (const extra of [{ storage: "{}" }, { changes: [{ op: "text", id: "hello", value: "hi" }] }]) {
    runScript("42", config, (r) => results.push(r));
    workers.at(-1).reply({ type: "ready" });
    workers.at(-1).reply({ ...complete(), ...extra });
    assert.equal(results.at(-1).type, "failed");
  }
});

test("等待上一批呈现时合并高频事件，各画布独立，挂起清除旧时钟和移动", async t => {
  const [pending, stopped] = [Promise.withResolvers(), Promise.withResolvers()];
  const workers = mockWorkers(t);
  const events = [];
  const config = { ...all, permissions: [...all.permissions, "canvas"],
    canvases: ["a", "b"].map(name => ({ name, width: 100, height: 100 })) };
  const { send, stop } = runScript("42", config, (result, event) => {
    events.push(event?.name ?? "start");
    if (!event) return pending.promise;
    if (event.name === "resume") return stopped.promise;
  });
  const worker = workers[0];
  worker.reply({ type: "ready" });
  const presenting = worker.reply(complete());
  const move = (index, x) => ({ name: "canvas", value: { type: "pointermove", index, x, y: 4, pointerType: "mouse", buttons: 0 } });
  for (let i = 0; i < 1000; i++) {
    send(move(0, i));
    send(move(1, i));
    send({ name: "frame", value: i });
  }
  assert.equal(worker.calls.length, 1);
  pending.resolve();
  await presenting;
  worker.reply(complete());
  worker.reply(complete());
  assert.deepEqual(worker.calls.slice(1), [move(0, 999), move(1, 999), { name: "frame", value: 999 }]);
  send({ name: "action", value: "keep" });
  send(move(0, 1));
  for (const name of ["timer", "frame", "time"]) send({ name, value: 123 });
  send({ name: "suspend" });
  send({ name: "resume" });
  for (let i = 0; i < 3; i++) worker.reply(complete());
  const finishing = worker.reply(complete());
  send({ name: "frame", value: 1000 });
  stop();
  stopped.resolve();
  await finishing;
  assert.deepEqual(events, ["start", "canvas", "canvas", "frame", "action", "suspend", "resume"]);
  assert.equal(worker.calls.at(-1).name, "resume");
  assert.equal(worker.terminated, 1);
});

test("未合并操作的队列有界，卡住的事件和销毁均在期限内结束且只终止一次", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const workers = mockWorkers(t);
  for (const scenario of ["burst", "event", "dispose"]) {
    const results = [];
    const { send, stop } = runScript("42", all, result => results.push(result));
    const worker = workers.at(-1);
    worker.reply({ type: "ready" });
    worker.reply(complete());
    if (scenario === "dispose") stop();
    else send({ name: "action", value: "click" });
    if (scenario === "burst") {
      for (let i = 0; i < 32; i++) send({ name: "action", value: "click" });
      assert.equal(worker.terminated, 0);
      send({ name: "action", value: "overflow" });
    } else {
      t.mock.timers.tick(eventMs + 249);
      assert.equal(worker.terminated, 0);
      t.mock.timers.tick(1);
    }
    worker.reply(complete());
    stop();
    assert.equal(worker.terminated, 1);
    assert.deepEqual(results.slice(1), scenario === "dispose" ? [] : [{ type: "failed", reason: "timeout" }]);
  }
});

test("存储按 UTF-8 精确计量，超频写入不覆盖已提交的值，下一秒恢复额度", t => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const values = new Map();
  const storage = scriptStorage("sample", false, { getItem: () => null, setItem: (k, v) => values.set(k, v) });
  const text = "字".repeat(Math.floor((storageBytes - 8) / 3));
  const exact = JSON.stringify({ a: text + "x".repeat((storageBytes - 8) % 3) });
  assert.equal(Buffer.byteLength(exact), storageBytes);
  storage.update(exact);
  for (let i = 2; i <= 10; i++) storage.update(JSON.stringify({ i }));
  now = 999;
  assert.throws(() => storage.update('{"i":11}'), /limit/);
  assert.equal(values.get("markdock.script.sample"), '{"i":10}');
  now = 1000;
  storage.update('{"i":12}');
  assert.throws(() => storage.update(exact.replace('"}', 'x"}')), /limit/);
  assert.equal(values.get("markdock.script.sample"), '{"i":12}');
});
