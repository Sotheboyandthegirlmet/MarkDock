import { executionMs, isReply, validSource, type Result, type Run } from "./protocol.ts";

export function runScript(source: string, onResult: (result: Result) => void) {
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let running = false;
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    worker?.terminate();
  }
  function finish(result: Result) {
    if (stopped) return;
    stop();
    onResult(result);
  }
  const unavailable = () => finish({ type: "failed", reason: "unavailable" });
  if (!validSource(source)) {
    finish({ type: "failed", reason: "script" });
    return stop;
  }
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "markdock-theme" });
    // Loading local chunks and compiling WASM is separate from guest execution time.
    timer = setTimeout(unavailable, 10_000);
    worker.onerror = (event) => {
      event.preventDefault();
      unavailable();
    };
    worker.onmessageerror = unavailable;
    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (stopped) return;
      if (!isReply(data)) return unavailable();
      if (data.type === "failed") return finish(data);
      if (data.type === "complete") return running ? finish(data) : unavailable();
      if (running) return unavailable();
      running = true;
      clearTimeout(timer);
      // Terminate even if WASM stops yielding to the QuickJS interrupt handler.
      timer = setTimeout(() => finish({ type: "failed", reason: "timeout" }), executionMs + 250);
      try {
        worker?.postMessage({ type: "run", source } satisfies Run);
      } catch {
        unavailable();
      }
    };
  } catch {
    unavailable();
  }
  return stop;
}
