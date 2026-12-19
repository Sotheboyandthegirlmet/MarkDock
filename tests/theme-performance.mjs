// Keep wall-clock measurements out of the parallel unit suite. This includes serialization
// and protocol validation, but no browser rendering, Worker transport or GPU work.
import test from "node:test";
import assert from "node:assert/strict";
import { createSession, loadEngine } from "../app/themes/sandbox/engine.ts";
import { memoryLimit } from "../app/themes/sandbox/protocol.ts";

test("QuickJS 连续 600 帧生成绘图批次，回调和堆占用保持有界", async t => {
  const start = performance.now();
  const engine = await loadEngine();
  const loaded = performance.now();
  const session = createSession(engine, {
    type: "run",
    config: { permissions: ["canvas"], canvases: [{ name: "sky", width: 1920, height: 1080 }] },
    source: `
      const sky = MarkDock.canvas.get("sky");
      const ctx = sky.getContext("2d");
      function draw(time) {
        ctx.clearRect(0, 0, sky.width, sky.height);
        ctx.fillStyle = "#66aaff";
        for (let i = 0; i < 128; i++) {
          ctx.fillRect((i * 71 + time / 20) % sky.width, (i * 47) % sky.height, 2, 2);
        }
        requestAnimationFrame(draw);
      }
      requestAnimationFrame(draw);
    `,
  });
  t.after(() => session.dispose());
  assert.equal(session.execute().type, "complete");
  const initialized = performance.now();
  const times = [];
  const samples = [];
  for (let i = 1; i <= 630; i++) {
    const before = performance.now();
    const result = session.execute({ name: "frame", value: i * 1000 / 60 });
    const duration = performance.now() - before;
    assert.equal(result.type, "complete", "frame " + i + ": " + result.reason);
    assert.equal(result.draw.length, 130);
    assert.deepEqual(result.watch, ["frame"]);
    if (i > 30) times.push(duration);
    if (i % 100 === 30) samples.push(session.memory());
  }
  times.sort((a, b) => a - b);
  const ms = duration => duration.toFixed(2) + " ms";
  t.diagnostic("WASM 加载 " + ms(loaded - start) + "，会话初始化 " + ms(initialized - loaded) +
    "，每批 130 条指令，P50 " + ms(times[299]) + "，P95 " + ms(times[569]) +
    "，QuickJS 堆采样 KiB " + samples.map(bytes => (bytes / 1024).toFixed(1)).join(" / "));
  assert.ok(samples.every(bytes => bytes > 0 && bytes < memoryLimit));
  // This fixed scene retains one callback and no frame history. Allow allocator headroom.
  assert.ok(Math.max(...samples) - samples[0] < 256 * 1024);
});
