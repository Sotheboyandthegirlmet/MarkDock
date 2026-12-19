import {
  eventMs, executionMs, isEvent, isReply, isRun, type Config, type Result, type Run, type ThemeEvent,
} from "./protocol.ts";

export function runScript(source: string, config: Config, onResult: (result: Result, event?: ThemeEvent) => void | Promise<void>,
  images?: Record<string, string>, surfaces?: OffscreenCanvas[], modules?: Run["modules"]) {
  const run: Run = { type: "run", source, config };
  if (images) run.images = images;
  if (modules) run.modules = modules;
  let current: ThemeEvent | undefined;
  if (surfaces?.length) run.surfaces = surfaces;
  const queue: ThemeEvent[] = [];
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let phase: "loading" | "busy" | "idle" | "disposing" | "stopped" = "loading";

  function terminate() {
    if (phase === "stopped") return;
    phase = "stopped";
    clearTimeout(timer);
    queue.length = 0;
    if (worker) {
      worker.terminate();
      worker = undefined;
    }
  }
  function fail(reason: Extract<Result, { type: "failed" }>["reason"]) {
    if (phase === "stopped") return;
    const silent = phase === "disposing";
    terminate();
    if (!silent) onResult({ type: "failed", reason }, current);
  }
  const unavailable = () => fail("unavailable");
  function post(message: Run | ThemeEvent, budget: number) {
    clearTimeout(timer);
    // Also terminate if WASM stops yielding to the interrupt handler.
    timer = setTimeout(() => fail("timeout"), budget + 250);
    try {
      if ("type" in message && message.surfaces) worker!.postMessage(message, message.surfaces);
      else worker!.postMessage(message);
    } catch {
      unavailable();
    }
  }
  function pump() {
    if (phase !== "idle" || !queue.length) return;
    phase = "busy";
    current = queue.shift()!;
    post(current, eventMs);
  }
  function send(event: ThemeEvent) {
    if (phase === "stopped" || phase === "disposing" || !isEvent(event, config.permissions)) return;
    // Preserve clicks and lifecycle order. Coalesce bursts of pointer, resize and data updates.
    if (event.name === "suspend") {
      // No stale ticks or motion after a slow draw. Actual presses and releases stay ordered.
      for (let i = queue.length - 1; i >= 0; i--) {
        const item = queue[i];
        if (item.name === "frame" || item.name === "timer" || item.name === "time" ||
            item.name === "pointermove" || (item.name === "canvas" && item.value.type === "pointermove"))
          queue.splice(i, 1);
      }
    }
    if (event.name === "canvas" ? event.value.type === "pointermove" :
        event.name !== "action" && event.name !== "suspend" && event.name !== "resume") {
      const index = queue.findIndex(item => item.name === event.name &&
        (item.name !== "canvas" || (item.value.type === "pointermove" &&
          event.name === "canvas" && item.value.index === event.value.index)));
      if (index !== -1) queue.splice(index, 1);
    }
    if (queue.length >= 32) return fail("timeout");
    queue.push(event);
    pump();
  }
  function stop() {
    if (phase === "disposing" || phase === "stopped") return;
    if (phase !== "idle") return terminate();
    phase = "disposing";
    post({ name: "dispose" }, eventMs);
  }
  if (!isRun(run)) {
    fail("script");
    return { stop, send };
  }
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "markdock-theme" });
    timer = setTimeout(unavailable, 10_000);
    worker.onerror = (event) => {
      event.preventDefault();
      unavailable();
    };
    worker.onmessageerror = unavailable;
    worker.onmessage = async ({ data }: MessageEvent<unknown>) => {
      if (phase === "stopped") return;
      if (phase === "disposing") return terminate();
      if (!isReply(data, config.permissions, { layers: config.canvases })) return unavailable();
      if (data.type === "failed") return fail(data.reason);
      if (data.type === "ready") {
        if (phase !== "loading") return unavailable();
        phase = "busy";
        return post(run, executionMs);
      }
      if (phase !== "busy") return unavailable();
      clearTimeout(timer);
      // Don't enqueue image decodes faster than the iframe can present them.
      try {
        const pending = onResult(data, current);
        if (pending instanceof Promise) await pending;
      } catch {
        return fail("script");
      }
      if (phase !== "busy") return;
      phase = "idle";
      pump();
    };
  } catch {
    unavailable();
  }
  return { stop, send };
}
