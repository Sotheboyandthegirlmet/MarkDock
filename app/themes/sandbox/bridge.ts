import type { Theme } from "../template.ts";
import type { Diagnostics } from "./diagnostics.ts";
import { mediaControls } from "./media.ts";
import { maxLogs, type Appearance, type Config, type Settings, type Stats, type ThemeEvent } from "./protocol.ts";
import { canvasEvents, fitCanvasSize, imagePath, type CanvasPointer } from "./canvasProtocol.ts";
import { runScript } from "./runtime.ts";
import { scriptStorage } from "./storage.ts";
import type { ScriptView } from "./view.ts";

const errors = {
  unavailable: "浏览器无法启动主题沙盒",
  timeout: "主题脚本运行超时",
  script: "主题脚本异常或超出资源限制",
  storage: "主题存储不可用或写入超限",
};

export type Snapshot = { preview: boolean; settings?: Settings; appearance: Appearance; bookmarks: Stats };

export function mountScript(page: HTMLElement, host: HTMLElement | null, theme: Theme, view: ScriptView, initial: Snapshot,
  report: (message: string) => void, ready: (active: boolean) => void, diagnostics: Diagnostics) {
  const doc = page.ownerDocument;
  const win = doc.defaultView!;
  const permissions = theme.permissions;
  const config: Config = { permissions };
  if (initial.settings) config.settings = initial.settings;
  const media = permissions.includes("media") ? mediaControls(page) : undefined;
  diagnostics.start();
  const viewport = () => ({ width: win.innerWidth, height: win.innerHeight, scrollY: win.scrollY });
  const auto = theme.canvases.some(c => c.auto);
  // Without the events grant, canvas dimensions must not reveal the user's viewport or DPR.
  const canvasSize = () => permissions.includes("events")
    ? fitCanvasSize(theme.canvases, win.innerWidth, win.innerHeight, win.devicePixelRatio)
    : fitCanvasSize(theme.canvases, 1280, 720, 1);
  if (permissions.includes("appearance")) config.appearance = initial.appearance;
  if (permissions.includes("bookmarks")) config.bookmarks = initial.bookmarks;
  if (permissions.includes("events")) config.viewport = viewport();
  if (permissions.includes("canvas")) {
    const size = canvasSize();
    config.canvases = theme.canvases.map(c => c.auto ? { ...c, ...size } : c);
  }

  let storage: ReturnType<typeof scriptStorage> | undefined;
  let runtime: ReturnType<typeof runScript> | undefined;
  let stopped = false;
  let started = false;
  let logCount = 0;
  let frame = 0;
  let resized = false;
  let lastFrame = -Infinity;
  const reduced = theme.fps === 60 ? window.matchMedia("(prefers-reduced-motion: reduce)") : undefined;
  const movements = new Map<number, CanvasPointer>();
  let pointer: { clientX: number; clientY: number } | undefined;
  let watch: string[] = [];
  let timer: number | undefined;
  let wake: number | undefined, due: number | undefined;
  function scheduleTimers(next?: number) {
    if (next === due) return;
    clearTimeout(wake);
    due = undefined;
    if (next === undefined || document.hidden || stopped) return;
    due = next;
    wake = window.setTimeout(() => {
      due = undefined;
      if (!document.hidden && !stopped) runtime?.send({ name: "timer", value: Date.now() });
    }, Math.max(16, Math.min(86400000, next - Date.now())));
  }
  let previous = initial;
  const listeners = new AbortController();
  const { signal } = listeners;

  function stop() {
    if (stopped) return;
    stopped = true;
    listeners.abort();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    scheduleTimers();
    media?.reset();
    runtime?.stop();
    view.reset(page);
  }
  function fail(reason: keyof typeof errors, event?: ThemeEvent) {
    diagnostics.fail(errors[reason], event);
    stop();
    ready(false);
    report(errors[reason] + "，已保留静态主题");
  }
  function tick() {
    timer = undefined;
    if (document.hidden || !watch.includes("time") || stopped) return;
    const now = Date.now();
    runtime?.send({ name: "time", value: now });
    timer = window.setTimeout(tick, 1000 - now % 1000);
  }
  function schedule() {
    if (frame || stopped || document.hidden) return;
    frame = requestAnimationFrame(time => {
      frame = 0;
      if (resized) runtime?.send({ name: "viewport", value: viewport(), canvasSize: auto ? canvasSize() : undefined });
      resized = false;
      for (const value of movements.values()) runtime?.send({ name: "canvas", value });
      movements.clear();
      if (watch.includes("frame")) {
        const fps = reduced?.matches === false ? 60 : 30;
        if (time - lastFrame >= 1000 / fps - 0.5) {
          lastFrame = time;
          runtime?.send({ name: "frame", value: time });
        } else schedule();
      }
      if (!pointer) return;
      const { clientX, clientY } = pointer;
      pointer = undefined;
      const x = Math.max(0, Math.min(1, clientX / Math.max(1, win.innerWidth)));
      const y = Math.max(0, Math.min(1, clientY / Math.max(1, win.innerHeight)));
      runtime?.send({ name: "pointermove", value: { x, y, clientX, clientY } });
    });
  }
  function resize() {
    resized = true;
    schedule();
  }

  try {
    if (permissions.includes("storage") && theme.storageId) {
      storage = scriptStorage(theme.storageId, initial.preview);
      config.storage = storage.initial;
      diagnostics.setStorage(storage.initial);
    }
  } catch {
    fail("storage");
    return;
  }

  const elements = new Map<number, HTMLImageElement>();
  const surfaces: OffscreenCanvas[] = [];
  signal.addEventListener("abort", () => {
    for (const element of elements.values()) element.removeAttribute("src");
    host?.replaceChildren();
  });
  const images: Record<string, string> = {};
  if (config.canvases?.length) {
    if (typeof OffscreenCanvas === "undefined") return fail("unavailable");
    for (const [path, data] of Object.entries(theme.assets))
      if (imagePath(path) && typeof data === "string") images[path] = data;
    for (const [index, spec] of config.canvases.entries()) {
      if (spec.layer) {
        if (!host) return fail("unavailable");
        // A DOM canvas transfers only once. Create fresh host-owned nodes for each session,
        // without copying any theme attributes, class names or CSS into the parent document.
        const canvas = document.createElement("canvas");
        canvas.width = spec.width;
        canvas.height = spec.height;
        canvas.dataset.layer = spec.layer;
        try {
          surfaces.push(canvas.transferControlToOffscreen());
        } catch {
          return fail("unavailable");
        }
        host.append(canvas);
        continue;
      }
      const element = page.querySelector<HTMLImageElement>('img[data-theme-canvas="' + spec.name + '"]');
      if (!element) return fail("unavailable");
      elements.set(index, element);
      if (!permissions.includes("events")) continue;
      for (const type of canvasEvents) element.addEventListener(type, event => {
        const { pointerType, buttons } = event;
        if (!event.isPrimary || !watch.includes("canvas") || document.hidden ||
            (pointerType !== "mouse" && pointerType !== "touch" && pointerType !== "pen")) return;
        const value: CanvasPointer = { index, type, pointerType, buttons,
          x: event.offsetX * spec.width / Math.max(1, element.clientWidth),
          y: event.offsetY * spec.height / Math.max(1, element.clientHeight) };
        if (type === "pointermove") {
          movements.set(index, value);
          schedule();
        } else {
          const movement = movements.get(index);
          if (movement) runtime?.send({ name: "canvas", value: movement });
          movements.delete(index);
          runtime?.send({ name: "canvas", value });
        }
      }, { signal, passive: true });
    }
  }

  runtime = runScript(theme.script!, config, async (result, event) => {
    if (stopped) return;
    if (result.type === "failed") return fail(result.reason, event);
    try {
      if (result.layers) {
        await Promise.all(result.layers.map(({ index, image }) => {
          const element = elements.get(index)!;
          element.src = image;
          return element.decode();
        }));
        if (stopped) return;
      }
      view.apply(page, result.changes);
      media?.apply(result.changes.filter(change => change.op === "media"), event);
    } catch {
      if (!stopped) fail("script", event);
      return;
    }
    try {
      if (result.storage !== undefined) storage!.update(result.storage);
    } catch {
      return fail("storage", event);
    }
    diagnostics.update(result, event);
    scheduleTimers(result.timers?.due);
    for (const line of result.logs) {
      if (logCount++ < maxLogs) console.info("[MarkDock theme.js]", line);
    }
    if (!started) {
      started = true;
      ready(true);
    }
    watch = result.watch;
    if (watch.includes("frame")) schedule();
    if (watch.includes("time") && timer === undefined && !document.hidden) tick();
  }, config.canvases?.length ? images : undefined, surfaces, theme.modules);
  if (permissions.includes("events")) {
    if (auto) {
      function watchDensity() {
        window.matchMedia("(resolution: " + window.devicePixelRatio + "dppx)").addEventListener("change", () => {
          resize();
          watchDensity();
        }, { once: true, signal });
      }
      watchDensity();
    }
    win.addEventListener("resize", resize, { signal });
    win.addEventListener("scroll", resize, { signal, passive: true });
    doc.addEventListener("pointermove", (event) => {
      if (!event.isPrimary || !watch.includes("pointermove") || document.hidden) return;
      pointer = { clientX: event.clientX, clientY: event.clientY };
      schedule();
    }, { signal, passive: true });
  }
  function visibility() {
    clearTimeout(timer);
    timer = undefined;
    scheduleTimers();
    if (document.hidden) media?.pause();
    cancelAnimationFrame(frame);
    frame = 0;
    pointer = undefined;
    movements.clear();
    runtime?.send({ name: document.hidden ? "suspend" : "resume" });
    if (!document.hidden && permissions.includes("events")) {
      resize();
      tick();
    }
  }
  document.addEventListener("visibilitychange", visibility, { signal });
  window.addEventListener("pagehide", (event) => { if (!event.persisted) stop(); }, { signal });
  if (document.hidden) visibility();

  return {
    stop,
    action(value: string, trusted: boolean) {
      const event: ThemeEvent = { name: "action", value };
      if (trusted) media?.authorize(event);
      runtime.send(event);
    },
    update(next: Snapshot) {
      if (stopped) return;
      if (previous.preview && !next.preview) {
        try { storage?.apply(); } catch { return fail("storage"); }
      }
      if (next.settings && previous.settings !== next.settings)
        runtime.send({ name: "settings", value: next.settings });
      if (config.bookmarks && JSON.stringify(previous.bookmarks) !== JSON.stringify(next.bookmarks))
        runtime.send({ name: "bookmarks", value: next.bookmarks });
      if (config.appearance && JSON.stringify(previous.appearance) !== JSON.stringify(next.appearance))
        runtime.send({ name: "appearance", value: next.appearance });
      previous = next;
    },
  };
}
