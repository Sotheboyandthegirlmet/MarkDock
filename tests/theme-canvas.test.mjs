import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { parseTemplate, restoreTheme } from "../app/themes/template.ts";
import { createSession, loadEngine } from "../app/themes/sandbox/engine.ts";
import { isRun, isEvent, isReply } from "../app/themes/sandbox/protocol.ts";
import { fitCanvasSize, maxCommands, maxDepth, maxPixels, validSize, withinBudget } from "../app/themes/sandbox/canvasProtocol.ts";
import { readScript } from "../app/themes/sandbox/script.ts";
import { canvasImages } from "../app/themes/sandbox/canvasImages.ts";
import { createPainter } from "../app/themes/sandbox/painter.ts";

global.document = new JSDOM("").window.document;
const engine = await loadEngine();
const home = "<ls-search></ls-search><ls-groups><ls-category></ls-category><ls-bookmark></ls-bookmark></ls-groups><ls-dock></ls-dock>";
const canvas = '<ls-canvas name="sky" class="layer" width="960" height="540"></ls-canvas>';
const canvases = [{ name: "sky", width: 960, height: 540 }, { name: "lake", width: 300, height: 150 }];
const config = { permissions: ["canvas"], canvases };
const viewport = { width: 500, height: 500, scrollY: 0 };
const run = { type: "run", config, source: "" };

function session(t, source, config = run.config) {
  const vm = createSession(engine, { ...run, config, source });
  t.after(() => vm.dispose());
  return vm.execute;
}

test("开发规范里的画布示例既可单独播放，也可选用指针", t => {
  const section = readFileSync("docs/THEME.md", "utf8").split("### Canvas 2D 绘图")[1];
  const snippet = lang => section.split("```" + lang)[1].split("```")[0];
  const { canvases } = parseTemplate(snippet("html") + home, 3, {}, {}, ["canvas"]);
  for (const grants of [{ permissions: ["canvas"] }, { permissions: ["canvas", "events"], viewport }]) {
    const execute = session(t, snippet("js"), { ...grants, canvases });
    assert.ok(execute().watch.includes("frame"));
    assert.equal(execute({ name: "frame", value: 100 }).draw[3][1], "arc");
    assert.ok(!execute({ name: "frame", value: 3101 }).watch.includes("frame"));
  }
});

test("混合图层文档示例可绘制三层，移动指针只重绘前景", t => {
  const section = readFileSync("docs/THEME.md", "utf8").split("#### 组合全屏和局部画布")[1];
  const snippet = lang => section.split("```" + lang)[1].split("```")[0];
  const permissions = ["events", "canvas"];
  const specs = parseTemplate(snippet("html") + home, 3, {}, {}, permissions).canvases;
  const canvases = specs.map(c => c.auto ? { ...c, width: 500, height: 500 } : c);
  const execute = session(t, snippet("js"), { permissions, canvases, viewport });
  assert.deepEqual(new Set(execute().draw.map(c => c[0])), new Set([0, 1, 2]));
  const moved = execute({ name: "pointermove", value: { x: 0.2, y: 0.5, clientX: 100, clientY: 250 } });
  assert.deepEqual(moved.draw.find(c => c[1] === "arc").slice(0, 4), [2, "arc", 100, 250]);
  assert.ok(moved.draw.every(c => c[0] === 2));
});

test("首页固定画布必须有 v3 权限，导入与缓存都检查位置、数量和像素上限", () => {
  const html = canvas + '<ls-canvas name="lake"></ls-canvas>' + home;
  const parse = extra => parseTemplate(extra + home, 3, {}, {}, ["canvas"]);
  const compiled = { html, apiVersion: 3, sources: {}, assets: {}, permissions: ["canvas"] };
  const entry = { script: "42", permissions: ["canvas"] };
  assert.deepEqual(restoreTheme(compiled, entry).canvases, canvases);
  assert.throws(() => restoreTheme(compiled), /canvas/);
  for (const version of [1, 2]) assert.throws(() => parseTemplate(html, version), /不支持/);
  for (const extra of [
    '<span data-theme-canvas="sky"></span>', '<canvas name="sky"></canvas>', canvas.repeat(2), canvas.replace("sky", "a.b"),
    canvas.replace("960", "0"), canvas.replace("540", "4097"), canvas.replace("960", "1e2"),
    canvas.replace("960", "4096").replace("540", "4096"), canvas.replace("class=", "onclick="),
    canvas.replace("></", ">fallback</"), '<ls-if name="dark">' + canvas + "</ls-if>",
    '<ls-button name="test">按钮' + canvas + "</ls-button>",
    Array.from("abcde", name => canvas.replace("sky", name)).join(""),
  ]) assert.throws(() => parse(extra), extra);
  assert.throws(() => parseTemplate(home.replace("<ls-groups>", "<ls-groups>" + canvas), 3, {}, {}, ["canvas"]));
  assert.throws(() => parseTemplate(home, 3, { dock: canvas }, {}, ["canvas"]));
});

test("全屏图层按声明顺序混排，固定尺寸优先，自动尺寸共用像素额度", () => {
  const extra = '<ls-canvas layer="background" name="back"></ls-canvas>' + canvas +
    '<ls-canvas layer="foreground" name="front"></ls-canvas>';
  const parse = html => parseTemplate(html + home, 3, {}, {}, ["canvas"]).canvases;
  const list = parse(extra);
  assert.deepEqual(list, [{ name: "back", layer: "background", auto: true }, canvases[0],
    { name: "front", layer: "foreground", auto: true }]);
  assert.deepEqual(parse(canvas.replace("class", 'layer="inline" class')), [canvases[0]]);
  assert.deepEqual(parse(canvas.replace("class", 'layer="foreground" class')), [{ ...canvases[0], layer: "foreground" }]);
  assert.deepEqual(fitCanvasSize(list, 600, 360, 2), { width: 1200, height: 720 });
  for (const [w, h] of [[3840, 2160], [1, 80000], [0, 0], [600, 1200]]) {
    const size = fitCanvasSize(list, w, h, 3);
    assert.ok(validSize(size));
    assert.ok(withinBudget(list.map(c => c.auto ? { ...c, ...size } : c)));
  }
  for (const bad of [extra.replace("background", "popup"), extra.replace("background", ""),
    extra.replace('name="back"', 'name="back" width="800"'), extra.replace("960", "2048").replace("540", "2048")])
    assert.throws(() => parse(bad));
  const script = (fps, permissions = ["canvas"]) => readScript({ apiVersion: 3,
    script: { entry: "theme.js", fps, permissions } }, { "theme.js": new TextEncoder().encode("42") }, new Uint8Array());
  assert.equal(script(60).fps, 60);
  assert.equal(script(30).fps, 30);
  for (const fps of [0, 120, "60", null]) assert.throws(() => script(fps), /fps/);
  assert.throws(() => script(60, []), /canvas/);
});

test("视口变化在回调前同步画布尺寸与绘图状态，滚动和固定图层不会清空状态", t => {
  const permissions = ["events", "canvas"];
  const execute = session(t, `
    const sky = MarkDock.canvas.get("sky"), ctx = sky.getContext("2d");
    const lake = MarkDock.canvas.get("lake").getContext("2d");
    if (sky.layer !== "background" || sky.on || sky.transferControlToOffscreen || !lake.canvas.on) throw 1;
    ctx.globalAlpha = 0.25; ctx.save(); lake.globalAlpha = 0.5;
    MarkDock.on("viewport", () => {
      ctx.restore();
      console.log([sky.width, sky.height, ctx.globalAlpha, lake.globalAlpha].join());
    });
  `, { permissions, viewport, canvases: [{ ...canvases[0], auto: true, layer: "background" }, canvases[1]] });
  assert.equal(execute().type, "complete");
  const event = { name: "viewport", value: viewport, canvasSize: { width: 800, height: 400 } };
  assert.ok(isEvent(event, permissions));
  assert.equal(isEvent(event, ["events"]), false);
  assert.equal(isEvent({ ...event, canvasSize: { width: 5000, height: 2 } }, permissions), false);
  assert.deepEqual(execute({ ...event, canvasSize: { width: 960, height: 540 } }).logs, ["960,540,0.25,0.5"]);
  assert.deepEqual(execute(event).logs, ["800,400,1,0.5"]);
});

test("画布和帧回调按权限开放，原生对象不会传给 QuickJS，状态和图层跨帧保留", t => {
  const plain = session(t, 'console.log([typeof MarkDock.canvas,typeof requestAnimationFrame,typeof OffscreenCanvas].join())', { permissions: [] });
  assert.deepEqual(plain().logs, ["undefined,undefined,undefined"]);
  const execute = session(t, `
    const sky = MarkDock.canvas.get("sky"), ctx = sky.getContext("2d");
    if (sky.on || sky.getContext("webgl") !== null || MarkDock.canvas.get("other") ||
        ctx !== sky.getContext("2d") || ctx.canvas !== sky || ctx.getImageData || sky.toDataURL) throw 1;
    const fill = ctx.createLinearGradient(0,0,0,sky.height);
    fill.addColorStop(0, "#fff");
    fill.addColorStop(1, "#000");
    ctx.fillStyle = fill;
    ctx.fillRect(0,0,sky.width,sky.height);
    ctx.save(); ctx.globalAlpha = .4;
    requestAnimationFrame(time => {
      cancelAnimationFrame(cancel);
      if (time !== 10 || ctx.globalAlpha !== .4) throw 1;
      ctx.restore();
      if (ctx.globalAlpha !== 1 || ctx.fillStyle !== fill) throw 1;
      ctx.beginPath(); ctx.arc(1,2,3,0,Math.PI,true); ctx.fill();
      requestAnimationFrame(() => MarkDock.canvas.get("lake").getContext("2d").drawImage("assets/bird.png",1,2));
    });
    const cancel = requestAnimationFrame(() => { throw 1 });
  `);
  const first = execute();
  assert.deepEqual(first.watch, ["frame"]);
  assert.deepEqual(first.draw[0], [0, "fillStyle", { points: [0, 0, 0, 540], stops: [[0, "#fff"], [1, "#000"]] }]);
  assert.deepEqual(first.draw[1], [0, "fillRect", 0, 0, 960, 540]);
  const next = execute({ name: "frame", value: 10 });
  assert.deepEqual(next.watch, ["frame"]);
  assert.deepEqual(next.draw.map(c => c[1]), ["restore", "beginPath", "arc", "fill"]);
  const last = execute({ name: "frame", value: 50 });
  assert.deepEqual(last.draw, [[1, "drawImage", "assets/bird.png", 1, 2]]);
  assert.deepEqual(last.watch, []);
});

test("画布指针需要 events 和 canvas，订阅只接收所属画布的事件并可退订", t => {
  const permissions = ["events", "canvas"];
  const event = { name: "canvas", value: { index: 1, type: "pointerdown", pointerType: "touch", buttons: 1, x: 15, y: 6 } };
  assert.ok(isEvent(event, permissions));
  for (const grants of [["canvas"], ["events"], []]) assert.equal(isEvent(event, grants), false);
  assert.equal(isEvent({ name: "frame", value: 1 }, ["events"]), false);
  assert.equal(isEvent({ ...event, value: { ...event.value, x: NaN } }, permissions), false);
  const execute = session(t, `
    const unsub = MarkDock.canvas.get("lake").on("pointerdown", event => {
      console.log([event.pointerType,event.x,event.y].join());
      unsub();
    });
  `, { permissions, canvases, viewport });
  assert.deepEqual(execute().watch, ["canvas"]);
  assert.deepEqual(execute({ ...event, value: { ...event.value, index: 0 } }).logs, []);
  const result = execute(event);
  assert.deepEqual(result.logs, ["touch,15,6"]);
  assert.deepEqual(result.watch, []);
});

test("协议只接受已声明的画布、合法指令和有限参数，超额批次不提交", t => {
  const reply = draw => ({ type: "complete", changes: [], logs: [], watch: [], draw });
  const ok = reply([[0, "fillRect", 1, 2, 3, 4]]);
  assert.ok(isRun(run));
  assert.ok(isReply(ok, ["canvas"], { commands: canvases }));
  assert.equal(isReply(ok, ["canvas"]), false); // Drawing batches must not reach the UI thread.
  assert.equal(isReply(ok, [], { commands: canvases }), false);
  for (const list of [[...canvases, canvases[0]], [{ name: "a", width: 4096, height: 4096 }], [{ ...canvases[0], id: 1 }]])
    assert.equal(isRun({ ...run, config: { ...config, canvases: list } }), false);
  for (const op of [
    [2, "fill"], [-1, "stroke"], [0, "save", 1], [0, "getImageData", 0, 0, 1, 1],
    [0, "fillStyle", "url(abc)"], [0, "fillStyle", { points: [0, 0, 1, 1], stops: [[2, "#fff"]] }],
    [0, "font", "4000px serif"], [0, "shadowBlur", 100], [0, "arc", 1, 2, -1, 0, 1],
    [0, "drawImage", "https://example.org/logo.png", 0, 0], [0, "drawImage", "assets/a.svg", 1, 1],
    [0, "translate", NaN, 0], [0, "scale", Infinity, 1], [0, "moveTo", null, 1],
  ]) assert.equal(isReply(reply([op]), ["canvas"], { commands: canvases }), false, JSON.stringify(op));
  for (const expr of [
    "ctx.globalAlpha=2", "ctx.fillRect(0,0,NaN,0)", "for(let i=0;i<257;i++)ctx.fill()",
    "for(let i=0;i<1025;i++)ctx.lineTo(0,1)", "for(let i=0;i<33;i++)requestAnimationFrame(()=>{})",
    "requestAnimationFrame(async () => {throw 1})",
  ]) {
    const execute = session(t, 'const ctx=MarkDock.canvas.get("lake").getContext("2d");'+expr);
    const init = execute();
    const result = init.type === "complete" ? execute({ name: "frame", value: 1 }) : init;
    assert.equal(result.type, "failed", expr);
  }
});

test("只有 Worker 能返回匹配画布的 PNG 图层，拒绝重复图层、非图片与过大输出", () => {
  const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB";
  const reply = (...layers) => ({ type: "complete", changes: [], logs: [], watch: [], layers });
  const layer = { index: 1, image };
  assert.ok(isReply(reply(layer), ["canvas"], { layers: canvases }));
  const mixed = [canvases[0], { ...canvases[1], layer: "foreground" }];
  assert.equal(isReply(reply(layer), ["canvas"], { layers: mixed }), false);
  assert.equal(isRun({ ...run, config: { ...config, canvases: mixed } }), false);
  assert.equal(isRun({ ...run, surfaces: [{}] }), false);
  assert.equal(isReply(reply(layer), ["canvas"], { commands: canvases }), false);
  assert.equal(isReply(reply(layer), [], { layers: canvases }), false);
  for (const result of [reply(layer, layer), reply({ index: 2, image }), reply({ index: 0, image: "https://example.org" }),
    reply({ index: 1, image: image + "0".repeat(400000) })])
    assert.equal(isReply(result, ["canvas"], { layers: canvases }), false);
});

test("原生图层不回读，只有局部图层编码 PNG，重设尺寸仍受总像素额度限制", async t => {
  global.FileReaderSync = class { readAsDataURL() { return "data:image/png;base64,iVBORw0KGgo"; } };
  t.after(() => { delete global.FileReaderSync; });
  const direct = { ...canvases[0], layer: "background", auto: true };
  const settings = [];
  const surface = { ...direct, getContext: (_, options) => {
    settings.push(options.willReadFrequently);
    return { fillRect() {} };
  } };
  const local = { ...canvases[1], getContext: surface.getContext, convertToBlob: async () => new Blob() };
  const painter = createPainter([surface, local], {}, [direct, canvases[1]]);
  assert.deepEqual(settings, [false, true]);
  const rect = [0, "fillRect", 0, 0, 5, 5];
  assert.deepEqual(await painter.paint([rect]), []);
  assert.deepEqual((await painter.paint([rect, [1, "fillRect", 0, 0, 5, 5]])).map(l => l.index), [1]);
  painter.resize({ width: 640, height: 960 });
  assert.equal(surface.width, 640);
  assert.equal(local.width, 300);
  assert.throws(() => painter.resize({ width: 2048, height: maxPixels / 2048 }), /budget/);
  assert.equal(surface.width, 640);
});

test("绘制器在不同批次之间累计栈和路径开销，限制重复铺满画布", async t => {
  global.FileReaderSync = class { readAsDataURL() { return "data:image/png;base64,iVBORw0KGgo"; } };
  t.after(() => { delete global.FileReaderSync; });
  const surface = { width: 2048, height: 2048, convertToBlob: async () => new Blob(), getContext: () => ({ save() {}, moveTo() {}, fillRect() {} }) };
  for (const [command, limit] of [[[0, "save"], maxDepth], [[0, "moveTo", 1, 1], maxCommands], [[0, "fillRect", 0, 0, 2048, 2048], 8]]) {
    const painter = createPainter([surface], {}, [{ name: "test", width: 2048, height: 2048 }]);
    await painter.paint(Array(limit).fill(command));
    if (command[1] === "fillRect") await assert.rejects(painter.paint(Array(limit + 1).fill(command)));
    else await assert.rejects(painter.paint([command]));
  }
});

test("包内图片先检查尺寸再解码，按路径复用，关闭时释放位图", async t => {
  let decoded = 0, closed = 0;
  const old = global.createImageBitmap;
  global.createImageBitmap = async () => { decoded++; return { width: 13, height: 7, close() { closed++; } }; };
  t.after(() => { if (old) global.createImageBitmap = old; else delete global.createImageBitmap; });
  const assets = {};
  for (const format of ["png", "jpeg", "webp"]) {
    const data = await sharp({ create: { width: 13, height: 7, channels: 3, background: "red" } }).toFormat(format).toBuffer();
    assets["assets/a." + format] = "data:image/" + format + ";base64," + data.toString("base64");
    if (format === "png") {
      data.writeUInt32BE(8192, 16);
      assets["assets/huge.png"] = "data:image/png;base64," + data.toString("base64");
    }
  }
  const images = canvasImages(assets);
  await assert.rejects(images.load("assets/huge.png"), /budget/);
  await assert.rejects(images.load("assets/missing.png"));
  assert.equal(decoded, 0);
  for (const path of ["assets/a.png", "assets/a.jpeg", "assets/a.webp"]) {
    await images.load(path);
    await images.load(path);
  }
  assert.equal(decoded, 3);
  images.close();
  assert.equal(closed, 3);
});
