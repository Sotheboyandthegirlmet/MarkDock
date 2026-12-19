import { maxLogs, type ThemeEvent, type Update } from "./protocol.ts";

// Metrics are sampled by the open inspector, without re-rendering the board on animation frames.
export function createDiagnostics() {
  let frames: number[] = [];
  let logs: string[] = [];
  let status = "正在启动", error = "";
  let storage = 0, timers = 0, memory = 0;
  const bytes = (text: string) => new TextEncoder().encode(text).length;
  return {
    start() {
      status = "正在启动";
      error = "";
      frames = [];
      logs = [];
      storage = timers = memory = 0;
    },
    setStorage(initial: string) { storage = bytes(initial); },
    fail(message: string, event?: ThemeEvent) {
      status = "运行失败";
      error = (event ? event.name === "action" ? "action:" + event.value : event.name : "初始化") + " · " + message;
    },
    update(result: Update, event?: ThemeEvent) {
      status = document.hidden ? "已挂起" : "运行中";
      if (result.memory !== undefined) memory = result.memory;
      timers = result.timers?.count ?? 0;
      if (event?.name === "frame") {
        frames.push(performance.now());
        if (frames.length > 64) frames.shift();
      }
      if (result.storage !== undefined) storage = bytes(result.storage);
      if (result.logs.length) logs = [...logs, ...result.logs].slice(-maxLogs);
    },
    read() {
      const since = performance.now() - 1000;
      return { status, error, logs, memory, storage, timers, fps: frames.filter(t => t > since).length };
    }
  };
}

export type Diagnostics = ReturnType<typeof createDiagnostics>;
