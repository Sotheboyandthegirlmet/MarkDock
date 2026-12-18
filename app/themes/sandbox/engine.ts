import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import { newQuickJSWASMModuleFromVariant, Scope, type QuickJSWASMModule } from "quickjs-emscripten-core";
import { executionMs, logLength, maxLogs, type Result } from "./protocol.ts";

export function loadEngine() {
  return newQuickJSWASMModuleFromVariant(variant);
}

export function evaluate(engine: QuickJSWASMModule, source: string): Result {
  const deadline = performance.now() + executionMs;
  const expired = () => performance.now() >= deadline;
  const logs: string[] = [];
  let ok = false;
  try {
    ok = Scope.withScope((scope) => {
      const runtime = scope.manage(engine.newRuntime({
        memoryLimitBytes: 16 * 1024 * 1024,
        maxStackSizeBytes: 256 * 1024,
        interruptHandler: expired,
      }));
      const vm = scope.manage(runtime.newContext());
      // No module loader, browser globals or host data. Never dump arbitrary guest objects.
      const output = scope.manage(vm.newObject());
      const log = scope.manage(vm.newFunction("log", (line) => {
        if (logs.length >= maxLogs || !line || vm.typeof(line) !== "string") return;
        const length = vm.getProp(line, "length").consume((value) => vm.getNumber(value));
        if (length <= logLength) logs.push(vm.getString(line));
      }));
      vm.setProp(output, "log", log);
      vm.setProp(vm.global, "console", output);

      const result = scope.manage(vm.evalCode(source, "theme.js", { type: "global" }));
      if (result.error || expired()) return false;
      // Bound microtasks too, including chains that continually enqueue new jobs.
      const jobs = scope.manage(runtime.executePendingJobs(1024));
      if (jobs.error || runtime.hasPendingJob() || expired()) return false;
      const state = vm.getPromiseState(result.value);
      if (state.type === "rejected") state.error.dispose();
      if (state.type === "fulfilled" && !state.notAPromise) state.value.dispose();
      return state.type === "fulfilled";
    });
  } catch {
    // A WASM trap or failed cleanup is fatal for this worker.
  }
  if (expired()) return { type: "failed", reason: "timeout" };
  return ok ? { type: "complete", logs } : { type: "failed", reason: "script" };
}
