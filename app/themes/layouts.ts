import { requireValid } from "./assets.ts";

// Only arrange existing React controls. No imported DOM, text, class or styles
// are ever mounted in the host. Missing fields (including future ones) survive.
const fields = {
  settings: "site themes files display colors descriptions dark",
  site: "hint logo name title description",
  category: "name symbol",
  bookmark: "name url description category access password",
  sort: "help items",
  login: "hint password",
  unlock: "hint password",
  logout: "hint",
  deleteCategory: "hint",
  deleteBookmark: "hint",
  copy: "url",
  preview: "move name cancel apply",
  error: "message",
} as const;
export type LayoutName = keyof typeof fields;
export const layoutNames = Object.keys(fields) as LayoutName[];
export function layoutPath(key: LayoutName) {
  return (key === "preview" || key === "error" ? "states/" : "dialogs/") + key + ".html";
}

export type LayoutNode = { kind: "slot"; name: string } |
  { kind: "row" | "stack" | "panel" | "rule"; children: LayoutNode[] };
export type Layout = LayoutNode[];

export function parseLayout(key: LayoutName, source: string): Layout {
  const template = document.implementation.createHTMLDocument().createElement("template");
  template.innerHTML = source;
  const allowed = new Set(fields[key].split(" "));
  const dialog = key !== "preview" && key !== "error";
  if (dialog) {
    allowed.add("header");
    if (key !== "settings" && key !== "copy") allowed.add("actions");
  }
  const seen = new Set<string>();
  const path = layoutPath(key);
  requireValid(template.content.querySelectorAll("*").length <= 40, path + " 最多 40 个布局元素");
  function walk(parent: ParentNode, level: number): Layout {
    requireValid(level <= 5, path + " 布局嵌套过深");
    const result: Layout = [];
    for (const node of parent.childNodes) {
      if (node.nodeType === 8 || (node.nodeType === 3 && !node.textContent?.trim())) continue;
      requireValid(node.nodeType === 1, path + " 只接受布局和系统插槽");
      const el = node as Element;
      if (el.localName === "ls-slot") {
        const name = el.getAttribute("name") ?? "";
        requireValid(allowed.has(name) && !seen.has(name) && el.attributes.length === 1 && !el.childNodes.length,
          path + " 插槽无效或重复：" + name);
        seen.add(name);
        result.push({ kind: "slot", name });
      } else {
        const kind = el.localName.slice(3);
        requireValid(el.localName.startsWith("ls-") && !el.attributes.length &&
          (kind === "row" || kind === "stack" || kind === "panel" || kind === "rule"), path + " 不支持 " + el.localName);
        const children = walk(el, level + 1);
        requireValid(kind === "rule" ? !children.length : children.length, path + " 布局内容无效");
        result.push({ kind, children });
      }
    }
    return result;
  }
  const layout = walk(template.content, 0);
  requireValid(seen.size, path + " 需要系统插槽");
  if (dialog && !seen.has("header")) layout.unshift({ kind: "slot", name: "header" });
  for (const name of allowed) {
    if (!seen.has(name) && name !== "header") layout.push({ kind: "slot", name });
  }
  const order: string[] = [];
  function visit(nodes: Layout) {
    for (const node of nodes) {
      if (node.kind === "slot") order.push(node.name);
      else visit(node.children);
    }
  }
  visit(layout);
  if (dialog) requireValid(order[0] === "header" && (!allowed.has("actions") || order.at(-1) === "actions"),
    path + " 标题须在开头，操作须在结尾");
  if (key === "preview") requireValid(order.indexOf("cancel") < order.indexOf("apply"), path + " 取消须在应用之前");
  return layout;
}
