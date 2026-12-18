import { requireValid, type Assets } from "./assets.ts";
import { nativeProps, type NativeProps } from "./markup.ts";
import { parseTokens, type ThemeTokens } from "./tokens.ts";
import { compileSystem } from "./system.ts";

const tags = new Set(
  "div main header footer section nav aside h1 h2 h3 p span strong em small b i ul li br hr".split(" "),
);
const actions = new Set("all starred categories sort settings login add-bookmark add-category".split(" "));
const extraActions = new Set(["search", "toggle-dark", "add"]);
const slots = new Set(
  "ls-search ls-action ls-groups ls-category ls-bookmark ls-favicon ls-dock ls-if".split(" "),
);

export const componentNames = ["dock", "context-menu", "category-menu", "sort-menu", "add-menu", "toast"] as const;
export type ComponentName = typeof componentNames[number];
type Sources = Partial<Record<ComponentName, string>>;

export type CompiledTheme = {
  sources: Sources;
  assets: Assets;
  apiVersion: 1 | 2;
  name: string;
  pixelChrome: boolean;
  background?: string;
  tokens?: ThemeTokens;
  system?: unknown;
  html: string;
  css: string;
};

type Context = {
  apiVersion: 1 | 2;
  classes: Set<string>;
  ids: Set<string>;
  assets: Assets;
  props: Map<Element, NativeProps>;
};

function fragment(html: string, context: Context, component?: ComponentName) {
  // Read an inert template. Only the allowlisted fields below are used to create React elements.
  const template = document.implementation.createHTMLDocument().createElement("template");
  template.innerHTML = html;
  const root = template.content;
  const elements = root.querySelectorAll("*");

  requireValid(elements.length <= 200, "模板最多支持 200 个元素");
  for (const el of elements) {
    const tag = el.localName;
    const allowed = component ? componentSlots(component, tag) : slots.has(tag);
    if (context.apiVersion === 2 && !allowed) {
      context.props.set(el, nativeProps(el, tags.has(tag), context.assets, context.ids));
    } else {
      requireValid((tags.has(tag) || allowed) && !el.closest("svg"), "不支持的标签：" + tag);
      for (const attr of el.attributes)
        requireValid(
          attr.name === "class" || (attr.name === "name" && (tag === "ls-action" || tag === "ls-if" || tag === "ls-icon")),
          "不支持的属性：" + attr.name,
        );
    }
    if (allowed && ["ls-search", "ls-groups", "ls-action", "ls-dock", "ls-category", "ls-bookmark", "ls-menu-items"].includes(tag))
      requireValid(!el.closest("details,progress,meter,video,audio"), "系统组件不能放在折叠或替代内容中");
    for (const token of el.classList) {
      requireValid(
        /^[\w:/.-]{1,96}$/.test(token) && token.split(":").length <= 5,
        "请使用普通 Tailwind 类或自定义 CSS 类",
      );
      context.classes.add(token);
    }
    let depth = 0;
    for (let p = el.parentElement; p; p = p.parentElement) requireValid(++depth <= 20, "模板嵌套过深");
  }
  return root;
}

function componentSlots(component: ComponentName, tag: string) {
  if (tag === "ls-if" || tag === "ls-icon") return true;
  if (component === "dock") return tag === "ls-action";
  return component !== "toast" && (tag === "ls-menu-items" || tag === "ls-menu-icon");
}

function hasField(root: Node, pattern: RegExp): boolean {
  return Array.from(root.childNodes).some((node): boolean => {
    if (node.nodeType === 3) return pattern.test(node.textContent ?? "");
    return node.nodeType === 1 && !(node as Element).matches("ls-if,svg,details,progress,meter,video,audio") && hasField(node, pattern);
  });
}

function parseComponent(component: ComponentName, html: string, context: Context) {
  const root = fragment(html, context, component);
  for (const el of root.querySelectorAll("*")) {
    const tag = el.localName;
    const name = el.getAttribute("name") || "";
    const item = el.closest("ls-menu-items");
    if (tag === "ls-action") {
      requireValid(actions.has(name) || extraActions.has(name), "未知操作：" + name);
      requireValid(!el.parentElement?.closest("ls-action"), "操作不能嵌套");
    }
    if (tag === "ls-icon") {
      requireValid(!el.childNodes.length, "ls-icon 应为空");
      requireValid(
        actions.has(name) || extraActions.has(name) || ["home", "star", "check"].includes(name) ||
          (!name && el.closest("ls-action")),
        "未知图标：" + name,
      );
    }
    if (tag === "ls-menu-icon") requireValid(item && !el.childNodes.length, "菜单图标只能放到菜单项内且应为空");
    if (tag === "ls-if") {
      const row = item || el.closest("ls-action");
      requireValid(
        ["admin", "dark"].includes(name) || (row && name === "active") ||
          (item && ["danger", "has-count"].includes(name)),
        "未知条件或条件位置有误：" + name,
      );
    }
  }
  if (component === "dock") {
    requireValid(hasSettings(root), "自定义导航必须提供 settings 操作");
  } else if (component === "toast") {
    requireValid(hasField(root, /{{\s*toast\.message\s*}}/), "请保留 {{ toast.message }}");
  } else {
    const loops = root.querySelectorAll("ls-menu-items");
    requireValid(loops.length === 1 && !loops[0].closest("ls-if"), "需要一个不受条件限制的 ls-menu-items");
    requireValid(hasField(loops[0], /{{\s*item\.label\s*}}/), "请在菜单项中保留 {{ item.label }}");
  }
  return root;
}

function hasSettings(root: DocumentFragment) {
  return Array.from(root.querySelectorAll('ls-action[name="settings"]')).some((el) => !el.closest("ls-if"));
}

export function parseTemplate(html: string, apiVersion: 1 | 2, sources: Sources = {}, assets: Assets = {}) {
  const classes = new Set<string>();
  const context: Context = { apiVersion, classes, assets, ids: new Set(), props: new Map() };
  const root = fragment(html, context);
  for (const el of root.querySelectorAll("*")) {
    const tag = el.localName;
    const key = el.getAttribute("name") || "";
    if (tag === "ls-action")
      requireValid(
        (actions.has(key) || (apiVersion === 2 && extraActions.has(key))) && !el.closest("ls-bookmark,ls-groups"),
        "未知操作或操作位置有误：" + key,
      );
    if (tag === "ls-if")
      requireValid(["pinned", "starred", "locked", "private", "admin"].includes(key), "未知条件：" + key);
    if (["ls-search", "ls-action", "ls-dock", "ls-category", "ls-favicon"].includes(tag))
      requireValid(!el.children.length, "此标签不能放子元素：" + tag);
    if (["ls-search", "ls-dock", "ls-groups", "ls-category"].includes(tag))
      requireValid(!el.closest("ls-if"), "核心组件不能放入条件中");
    if (["ls-search", "ls-dock"].includes(tag))
      requireValid(!el.closest("ls-groups"), "导航及搜索应在循环外");
    if (tag === "ls-category" || tag === "ls-bookmark")
      requireValid(
        el.closest("ls-groups") && !el.parentElement?.closest("ls-bookmark,ls-if"),
        "请检查分类和书签循环",
      );
    if (tag === "ls-favicon") requireValid(el.closest("ls-bookmark"), "图标必须在书签内");
  }
  for (const tag of ["ls-search", "ls-groups", "ls-category", "ls-bookmark"])
    requireValid(root.querySelectorAll(tag).length === 1, "需要且只能有一个 <" + tag + ">");
  const components: Partial<Record<ComponentName, DocumentFragment>> = {};
  for (const [key, source] of Object.entries(sources)) {
    const name = key as ComponentName;
    requireValid(apiVersion === 2 && componentNames.includes(name), "不支持的组件：" + key);
    try {
      components[name] = parseComponent(name, source, context);
    } catch (error) {
      throw new Error("components/" + name + ".html：" + (error as Error).message);
    }
  }
  requireValid(classes.size <= 400, "样式类数量超限");
  const docks = root.querySelectorAll("ls-dock");
  requireValid(apiVersion === 1 || docks.length <= 1, "只允许一个 <ls-dock>");
  const dock = docks.length > 0;
  requireValid(dock || hasSettings(root), "自定义导航必须提供 settings 操作");
  requireValid(!components.dock || dock, "使用 dock.html 时请保留 ls-dock");
  return { root, components, dock, dockClass: docks[0]?.className ?? "", classes, props: context.props };
}

export function restoreTheme(compiled: CompiledTheme) {
  const { classes, ...template } = parseTemplate(compiled.html, compiled.apiVersion, compiled.sources, compiled.assets);
  const tokens = parseTokens(compiled.tokens, compiled.apiVersion);
  const systemCSS = compileSystem(compiled.system, compiled.apiVersion, compiled.assets);
  return { ...compiled, tokens, systemCSS, ...template };
}

export type Theme = ReturnType<typeof restoreTheme>;
