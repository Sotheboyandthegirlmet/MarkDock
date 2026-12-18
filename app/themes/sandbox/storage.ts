import { validStorage } from "./protocol.ts";

// A preview may read its own saved settings, but never commits changes until Apply.
export function scriptStorage(id: string, preview: boolean, store: Storage = localStorage) {
  const key = "markdock.script." + id;
  const initial = store.getItem(key) ?? "{}";
  if (!validStorage(initial)) throw new Error("Invalid theme storage");
  let staged: string | undefined;
  let writes = 0;
  let start = performance.now();
  function commit() {
    if (preview || staged === undefined) return;
    if (staged === "{}") store.removeItem(key);
    else store.setItem(key, staged);
    staged = undefined;
  }
  return {
    initial,
    update(data: string) {
      const now = performance.now();
      if (now - start >= 1000) {
        writes = 0;
        start = now;
      }
      if (++writes > 10 || !validStorage(data)) throw new Error("Theme storage limit");
      staged = data;
      commit();
    },
    apply() {
      preview = false;
      commit();
    },
  };
}
