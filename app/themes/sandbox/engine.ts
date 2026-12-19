import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import { newQuickJSWASMModuleFromVariant, Scope, type QuickJSHandle, type QuickJSWASMModule } from "quickjs-emscripten-core";
import { eventMs, executionMs, isReply, memoryLimit, modulePath, storageBytes, type Result, type Run, type ThemeEvent } from "./protocol.ts";
import { sdk } from "./sdk.ts";

export function loadEngine() {
  return newQuickJSWASMModuleFromVariant(variant);
}

// A Worker owns one context for the lifetime of the preview/applied theme.
// Handles for a single call are always released before accepting another event.
export function createSession(engine: QuickJSWASMModule, run: Run) {
  const lifetime = new Scope();
  let deadline = performance.now() + executionMs;
  const expired = () => performance.now() >= deadline;
  const runtime = lifetime.manage(engine.newRuntime({
    memoryLimitBytes: memoryLimit,
    maxStackSizeBytes: 256 * 1024,
    interruptHandler: expired,
  }));
  const vm = lifetime.manage(runtime.newContext());
  const modules = run.modules;
  if (modules) {
    runtime.setModuleLoader(path => {
      if (!modulePath.test(path) || !Object.hasOwn(modules, path)) throw new Error("Unknown theme module");
      return modules[path];
    }, (base, name) => {
      // The entry can import ./scripts/foo.js. Siblings use ./foo.js.
      if (!name.startsWith("./")) throw new Error("Expected relative import");
      const path = (base === "theme.js" ? "" : "scripts/") + name.slice(2);
      if (!modulePath.test(path) || !Object.hasOwn(modules, path)) throw new Error("Unknown theme module");
      return path;
    });
  }
  let dispatch: QuickJSHandle;
  let flush: QuickJSHandle;
  const dispose = () => lifetime.dispose();

  function execute(event?: ThemeEvent): Result {
    if (event) deadline = performance.now() + eventMs;
    try {
      return Scope.withScope((scope): Result => {
        let remaining = 1024;
        function settle(value: QuickJSHandle) {
          if (runtime.hasPendingJob()) {
            if (!remaining) throw new Error();
            const jobs = scope.manage(runtime.executePendingJobs(remaining));
            if (jobs.error || runtime.hasPendingJob()) throw new Error();
            remaining -= jobs.value;
          }
          const state = vm.getPromiseState(value);
          if (state.type === "rejected") state.error.dispose();
          if (state.type === "fulfilled" && !state.notAPromise) state.value.dispose();
          if (state.type !== "fulfilled" || expired()) throw new Error();
        }
        function call(fn: QuickJSHandle, arg?: object) {
          const args = arg ? [scope.manage(vm.newString(JSON.stringify(arg)))] : [];
          const result = scope.manage(vm.callFunction(fn, vm.undefined, args));
          if (result.error) throw new Error();
          return result.value;
        }
        if (!event) {
          const factory = scope.manage(vm.evalCode(sdk, "markdock.js", { type: "global" }));
          if (factory.error) throw new Error();
          const api = call(factory.value, run.config);
          dispatch = lifetime.manage(vm.getProp(api, "dispatch"));
          flush = lifetime.manage(vm.getProp(api, "flush"));
          const result = scope.manage(vm.evalCode(run.source, "theme.js", { type: modules ? "module" : "global" }));
          if (result.error) throw new Error();
          settle(result.value);
        }
        settle(call(dispatch, event ?? { name: "ready" }));

        // Never dump arbitrary guest objects or transfer unbounded strings to the Worker.
        const packet = call(flush);
        if (vm.typeof(packet) !== "string" || runtime.hasPendingJob()) throw new Error();
        const length = vm.getProp(packet, "length").consume((value) => vm.getNumber(value));
        if (length > 3 * storageBytes) throw new Error();
        const data: unknown = JSON.parse(vm.getString(packet));
        if (!isReply(data, run.config.permissions, { commands: run.config.canvases }) || data.type !== "complete" || expired()) throw new Error();
        return data;
      });
    } catch {
      return { type: "failed", reason: expired() ? "timeout" : "script" };
    }
  }
  function memory() {
    return runtime.computeMemoryUsage().consume(usage =>
      vm.getProp(usage, "memory_used_size").consume(size => vm.getNumber(size)));
  }
  return { execute, dispose, memory };
}
