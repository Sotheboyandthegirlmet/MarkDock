import type { Change } from "./protocol.ts";

type Child = { id: string; tag: Extract<Change, { op: "create" }>["tag"] };
type Override = {
  children?: Child[];
  text?: string;
  style?: Record<string, string>;
  classes?: Map<string, boolean>;
};

// React owns the text/class/style of declared elements, including conditional
// ones that can be unmounted and mounted again. Root variables bypass page renders.
export function createScriptView(targets: Set<string> = new Set()) {
  const parents = new Map<string, string>();
  const overrides = new Map<string, Override>();
  const listeners = new Set<() => void>();
  const rootKeys = new Set<string>();
  const fields = new Set<string>();

  function apply(page: HTMLElement, changes: Change[]) {
    let notify = false;
    for (const change of changes) {
      const { op } = change;
      if (op === "media") continue;
      const id = op === "state" ? "" : change.id;
      const key = "key" in change ? change.key : "";
      fields.add(op + ":" + id + ":" + key);
      if (fields.size > 256) throw new Error("Too many theme fields");
      if (op === "create") {
        const { parent, tag, value } = change;
        if (!targets.has(parent) || targets.has(id) || parents.has(id) || parents.size >= 64)
          throw new Error("Invalid dynamic child");
        const item = overrides.get(parent);
        parents.set(id, parent);
        overrides.set(parent, { ...item, children: [...(item?.children ?? []), { id, tag }] });
        overrides.set(id, { text: value });
        notify = true;
      } else if (op === "remove") {
        const parent = parents.get(id);
        if (!parent) continue;
        const item = overrides.get(parent)!;
        parents.delete(id);
        overrides.delete(id);
        overrides.set(parent, { ...item, children: item.children!.filter(child => child.id !== id) });
        notify = true;
      } else if (op === "state") {
        const attr = "data-theme-" + key;
        rootKeys.add(attr);
        if (change.value === null) page.removeAttribute(attr);
        else page.setAttribute(attr, change.value);
      } else if (op === "style" && !id) {
        rootKeys.add(key);
        page.style.setProperty(key, change.value);
      } else {
        const item = { ...overrides.get(id) };
        if (op === "text") item.text = change.value;
        if (op === "style") {
          item.style = { ...item.style };
          if (change.value === null) delete item.style[key];
          else item.style[key] = change.value;
        }
        if (op === "class") {
          item.classes = new Map(item.classes);
          item.classes.set(key, change.value);
        }
        overrides.set(id, item);
        notify = true;
      }
    }
    if (notify) for (const listener of listeners) listener();
  }

  return {
    apply,
    read: (id: string) => overrides.get(id),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    reset(page: HTMLElement) {
      for (const key of rootKeys) {
        if (key.startsWith("--")) page.style.removeProperty(key);
        else page.removeAttribute(key);
      }
      fields.clear();
      parents.clear();
      rootKeys.clear();
      overrides.clear();
      for (const listener of listeners) listener();
    },
  };
}

export type ScriptView = ReturnType<typeof createScriptView>;
