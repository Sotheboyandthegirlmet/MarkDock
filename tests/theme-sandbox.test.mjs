import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine, evaluate } from "../app/themes/sandbox/engine.ts";
import { executionMs, isRun, isReply, logLength, maxLogs, scriptBytes } from "../app/themes/sandbox/protocol.ts";
import { runScript } from "../app/themes/sandbox/runtime.ts";

const engine = await loadEngine();
const run = (source) => evaluate(engine, source);

test("每次创建独立 QuickJS 环境，只有有限的日志输出，微任务可在本次初始化内完成", () => {
  const result = run(`
    for (const name of ["window", "document", "fetch", "XMLHttpRequest", "WebSocket", "Worker",
      "postMessage", "importScripts", "localStorage", "indexedDB", "process", "require", "MarkDock"]) {
      if (name in globalThis) throw new Error(name);
    }
    globalThis.saved = 42;
    console.log({ toString() { throw 1 } });
    console.log(String(saved));
    Promise.resolve().then(() => console.log("done"));
  `);
  assert.deepEqual(result, { type: "complete", logs: ["42", "done"] });
  assert.deepEqual(run('console.log(typeof saved)'), { type: "complete", logs: ["undefined"] });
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
  assert.deepEqual(run("42"), { type: "complete", logs: [] });
});

test("通信只接受合法消息，按 UTF-8 字节限制源码", () => {
  assert.ok(isRun({ type: "run", source: "x".repeat(scriptBytes) }));
  assert.ok(isReply({ type: "complete", logs: ["ok"] }));
  for (const value of [null, {}, [], "run", { type: "run", source: 1 }, { type: "run", source: "\0" },
    { type: "run", source: "字".repeat(scriptBytes / 2) }, { type: "failed", reason: "other" },
    { type: "complete", logs: [{}] }, { type: "complete", logs: Array(maxLogs + 1).fill("") },
    { type: "complete", logs: ["x".repeat(logLength + 1)] }]) {
    assert.equal(isRun(value), false);
    assert.equal(isReply(value), false);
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
    reply(data) { this.onmessage({ data }); }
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
  const start = () => runScript("42", (result) => results.push(result));
  const stop = start();
  assert.deepEqual(workers[0].calls, []);
  workers[0].reply({ type: "ready" });
  assert.deepEqual(workers[0].calls, [{ type: "run", source: "42" }]);
  t.mock.timers.tick(executionMs + 250);
  workers[0].reply({ type: "complete", logs: [] });
  stop();
  start()();
  workers[1].reply({ type: "ready" });
  assert.deepEqual(workers[1].calls, []);
  assert.deepEqual(results, [{ type: "failed", reason: "timeout" }]);
  for (const reply of [{ type: "complete", logs: [] }, { type: "other" }, null]) {
    start();
    workers.at(-1).reply(reply);
  }
  start();
  t.mock.timers.tick(10_000);
  assert.equal(results.length, 5);
  assert.ok(results.slice(1).every((r) => r.reason === "unavailable"));
  assert.ok(workers.every((worker) => worker.terminated === 1));
});
