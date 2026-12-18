import { requireValid, type Assets } from "./assets.ts";
import { nativeProps, type NativeProps } from "./markup.ts";
import { parseTokens, type ThemeTokens } from "./tokens.ts";
import { layoutNames, layoutPath, parseLayout, type Layout, type LayoutName } from "./layouts.ts";
import { compileSystem } from "./system.ts";
import { parseStartup, type Startup } from "./startupConfig.ts";
import { validName, type Permission } from "./sandbox/protocol.ts";
import { validSize, withinBudget, type CanvasDeclaration } from "./sandbox/canvasProtocol.ts";
import type { readScript } from "./sandbox/script.ts";

const tags = new Set(
  "div main header footer section nav aside h1 h2 h3 p span strong em small b i ul li br hr".split(" "),
);
const actions = new Set("all starred categories sort settings login add-bookmark add-category".split(" "));
const extraActions = new Set([
  "search", "toggle-dark", "add", "layout", "sidebar", "clear", "site",
  "sort-default", "sort-name", "sort-latest", "sort-categories", "sort-pinned",
]);
const slots = new Set(
  "ls-search ls-action ls-groups ls-category ls-bookmark ls-favicon ls-dock ls-if".split(" "),
);

const pageSlots = new Set(["ls-categories", "ls-filter", "ls-jump", "ls-symbol", "ls-logo", "ls-icon", "ls-command"]);
const conditions = new Set((
  "admin guest dark light pinned starred locked private searching idle pending preview descriptions " +
  "collapsed expanded draggable empty-group has-description all filter-starred filter-category selected sidebar grid list " +
  "sort-default sort-name sort-latest has-pins has-bookmarks has-categories first last"
).split(" "));
const commands = new Set("open copy pin move-first sort-bookmarks star edit delete toggle-category add-bookmark sort-categories".split(" "));
const controls = "ls-action,ls-command,ls-open,ls-more,ls-grip,ls-filter,ls-jump,ls-toggle,ls-clear,ls-button";
const required = {
  search: ["ls-input"],
  category: ["ls-toggle", "ls-more"],
  bookmark: ["ls-open", "ls-more", "ls-grip"],
};
export const componentNames = [
  "dock", "context-menu", "category-menu", "sort-menu", "add-menu", "toast",
  "search", "category", "bookmark", "states/empty", "states/empty-group",
  "states/no-results", "states/no-starred", "states/loading",
] as const;
export type ComponentName = typeof componentNames[number];
export function componentPath(name: ComponentName) {
  return (name.startsWith("states/") ? name : "components/" + name) + ".html";
}
type Sources = Record<string, string>;

export type ThemeVersion = 1 | 2 | 3;
export function isThemeVersion(value: unknown): value is ThemeVersion {
  return value === 1 || value === 2 || value === 3;
}

export type CompiledTheme = {
  sources: Sources;
  assets: Assets;
  apiVersion: ThemeVersion;
  name: string;
  pixelChrome: boolean;
  background?: string;
  startup?: Startup;
  tokens?: ThemeTokens;
  system?: unknown;
  html: string;
  css: string;
};

type Context = {
  apiVersion: ThemeVersion;
  classes: Set<string>;
  ids: Set<string>;
  targets: Set<string>;
  canvases: CanvasDeclaration[];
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
    if (component === "category" || component === "bookmark" || component === "states/empty-group")
      requireValid(!el.hasAttribute("id") && !["audio", "video"].includes(tag), "循环模板不允许 id 或播放器");
    const button = context.apiVersion === 3 && tag === "ls-button";
    if (context.apiVersion === 3) requireValid(!el.hasAttribute("data-theme-canvas"), "画布标记由 ls-canvas 生成");
    const canvas = context.apiVersion === 3 && !component && tag === "ls-canvas";
    if (canvas) {
      const name = el.getAttribute("name");
      const layer = el.getAttribute("layer") ?? "inline";
      requireValid(layer === "inline" || layer === "background" || layer === "foreground", "不支持的画布图层");
      requireValid(validName(name) && !context.canvases.some(item => item.name === name), "画布需要唯一的有效名称");
      requireValid(!el.childNodes.length && !el.closest(controls + ",ls-if,ls-categories,ls-groups,summary"),
        "ls-canvas 应为空，且只能放在首页的非循环、非条件、非交互区域");
      const width = el.getAttribute("width"), height = el.getAttribute("height");
      if (layer !== "inline" && width === null && height === null) {
        context.canvases.push({ name, layer, auto: true });
      } else {
        requireValid(layer === "inline" || (width !== null && height !== null), "全屏画布请同时指定或省略宽高");
        const size = { width: Number(width ?? 300), height: Number(height ?? 150) };
        requireValid(/^[1-9]\d{0,3}$/.test(width ?? "300") && /^[1-9]\d{0,3}$/.test(height ?? "150") && validSize(size),
          "画布宽高应为 1–4096 的整数");
        context.canvases.push(layer === "inline" ? { name, ...size } : { name, layer, ...size });
        if (layer === "inline") context.props.set(el, size);
      }
      requireValid(withinBudget(context.canvases), "画布最多 4 个，总像素不能超过 4194304");
    }
    const allowed = canvas || button || (component ? componentSlots(component, tag) : slots.has(tag) || (context.apiVersion >= 2 && pageSlots.has(tag)));
    if (context.apiVersion >= 2 && !allowed) {
      context.props.set(el, nativeProps(el, tags.has(tag), context.assets, context.ids));
    } else {
      requireValid((tags.has(tag) || allowed) && !el.closest("svg"), "不支持的标签：" + tag);
      for (const attr of el.attributes)
        requireValid(
          attr.name === "class" || (canvas && ["width", "height", "layer"].includes(attr.name)) ||
            (attr.name === "name" && (button || canvas || ["ls-action", "ls-if", "ls-icon", "ls-command", "ls-menu-items"].includes(tag))),
          "不支持的属性：" + attr.name,
        );
    }
    if (context.apiVersion === 3 && (button || el.hasAttribute("data-theme-id"))) {
      const id = el.getAttribute(button ? "name" : "data-theme-id");
      requireValid(validName(id) && !el.closest("ls-groups,ls-categories,ls-menu-items,summary") &&
        (!component || ["search", "dock", "states/empty", "states/no-results", "states/no-starred", "states/loading"].includes(component)),
        "脚本控件名称或位置无效，请放在非循环模板中");
      if (button) {
        requireValid(el.textContent?.trim() && !el.querySelector("ls-search,ls-dock,ls-category"), "ls-button 需要独立的按钮文字");
      } else {
        requireValid(!context.targets.has(id) && tags.has(tag) && !["br", "hr"].includes(tag) && !el.children.length &&
          !el.closest(controls), "data-theme-id 只能标记唯一的普通文本元素");
        context.targets.add(id);
      }
    }
    if (allowed && !["ls-if", "ls-icon", "ls-favicon"].includes(tag))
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
  if (component === "dock" || component.startsWith("states/"))
    return tag === "ls-action" || (component === "states/empty-group" && tag === "ls-command");
  if (component === "search") return tag === "ls-input" || tag === "ls-clear";
  if (component === "category") return ["ls-toggle", "ls-more", "ls-symbol", "ls-command"].includes(tag);
  if (component === "bookmark") return ["ls-open", "ls-more", "ls-grip", "ls-favicon", "ls-command"].includes(tag);
  return component !== "toast" && (tag === "ls-menu-items" || tag === "ls-menu-icon");
}

function hasField(root: Node, pattern: RegExp): boolean {
  return Array.from(root.childNodes).some((node): boolean => {
    if (node.nodeType === 3) return pattern.test(node.textContent ?? "");
    return node.nodeType === 1 && !(node as Element).matches("ls-if,svg,details,progress,meter,video,audio") && hasField(node, pattern);
  });
}

function validateControl(el: Element) {
  const tag = el.localName;
  const name = el.getAttribute("name") ?? "";
  if (el.matches(controls + ",ls-input")) {
    requireValid(!el.parentElement?.closest(controls), "操作不能嵌套");
    requireValid(!el.querySelector("details,video,audio"), "按钮内不能放置交互元素");
  }
  if (tag === "ls-command") {
    requireValid(commands.has(name) && !el.childNodes.length, "未知操作或操作内容不为空：" + name);
  }
  if (["ls-symbol", "ls-logo", "ls-input", "ls-favicon"].includes(tag))
    requireValid(!el.childNodes.length, tag + " 应为空");
  if (tag === "ls-icon") {
    requireValid(!el.childNodes.length, "ls-icon 应为空");
    requireValid(actions.has(name) || extraActions.has(name) || ["home", "star", "check"].includes(name) ||
      (!name && el.closest("ls-action")), "未知图标：" + name);
  }
}

function parseComponent(component: ComponentName, html: string, context: Context) {
  const root = fragment(html, context, component);
  for (const el of root.querySelectorAll("*")) {
    const tag = el.localName;
    const name = el.getAttribute("name") || "";
    validateControl(el);
    const item = el.closest("ls-menu-items");
    if (tag === "ls-action") requireValid(actions.has(name) || extraActions.has(name), "未知操作：" + name);
    if (tag === "ls-menu-icon") requireValid(item && !el.childNodes.length, "菜单图标只能放到菜单项内且应为空");
    if (tag === "ls-if") {
      const row = item || el.closest("ls-action");
      requireValid(
        conditions.has(name) || (row && name === "active") ||
          (item && ["danger", "has-count"].includes(name)),
        "未知条件或条件位置有误：" + name,
      );
    }
  }
  if (Object.hasOwn(required, component)) {
    for (const tag of required[component as keyof typeof required]) {
      const list = root.querySelectorAll(tag);
      requireValid(list.length === 1 && !list[0].closest("ls-if"), "需要一个不受条件限制的 " + tag);
    }
  } else if (component.startsWith("states/")) {
    requireValid(root.childElementCount || root.textContent?.trim(), "状态模板不能为空");
  } else if (component === "dock") {
    requireValid(hasSettings(root), "自定义导航必须提供 settings 操作");
  } else if (component === "toast") {
    requireValid(hasField(root, /{{\s*toast\.message\s*}}/), "请保留 {{ toast.message }}");
  } else {
    const loops = root.querySelectorAll("ls-menu-items");
    const used = new Set<string>();
    for (const loop of loops) {
      requireValid(!loop.closest("ls-if") && !loop.parentElement?.closest("ls-menu-items"), "菜单循环不能嵌套或带条件");
      requireValid(hasField(loop, /{{\s*item\.label\s*}}/), "请在菜单项中保留 {{ item.label }}");
      for (const action of (loop.getAttribute("name") ?? "").trim().split(/\s+/)) {
        requireValid(!used.has(action) && /^[a-z-]*$/.test(action), "菜单操作重复或无效：" + action);
        used.add(action);
      }
    }
    requireValid(used.has(""), "需要一个默认 ls-menu-items 保留其余操作");
  }
  return root;
}

function hasSettings(root: DocumentFragment) {
  return Array.from(root.querySelectorAll('ls-action[name="settings"]')).some((el) => !el.closest("ls-if"));
}

export function parseTemplate(html: string, apiVersion: ThemeVersion, sources: Sources = {}, assets: Assets = {},
  permissions: Permission[] = []) {
  requireValid(isThemeVersion(apiVersion), "不支持的 apiVersion");
  const classes = new Set<string>();
  const context: Context = { apiVersion, classes, assets, ids: new Set(), targets: new Set(), canvases: [], props: new Map() };
  const root = fragment(html, context);
  requireValid(!context.canvases.length || permissions.includes("canvas"), "ls-canvas 需要 canvas 脚本权限");
  for (const el of root.querySelectorAll("*")) {
    const tag = el.localName;
    const key = el.getAttribute("name") || "";
    if (apiVersion >= 2) {
      validateControl(el);
      if (tag === "ls-categories") {
        requireValid(!el.parentElement?.closest("ls-categories,ls-groups,ls-action") &&
          !el.querySelector("ls-groups,ls-search,ls-dock,ls-action,ls-categories"), "分类目录不能嵌套循环或全局操作");
      }
      if (tag === "ls-filter" || tag === "ls-jump")
        requireValid(el.closest("ls-categories"), tag + " 需要分类目录");
      if (tag === "ls-command" || tag === "ls-symbol")
        requireValid(el.closest("ls-categories,ls-groups") && !el.closest("ls-bookmark"), tag + " 需要分类上下文");
      if (tag === "ls-action" || tag === "ls-category")
        requireValid(!el.querySelector("ls-search,ls-groups,ls-dock,ls-bookmark,ls-category,ls-command,ls-action"), "操作不能嵌套核心组件");
    }
    if (tag === "ls-action")
      requireValid(
        (actions.has(key) || (apiVersion >= 2 && extraActions.has(key))) && !el.closest("ls-bookmark,ls-groups"),
        "未知操作或操作位置有误：" + key,
      );
    if (tag === "ls-if") {
      const allowed = apiVersion >= 2
        ? conditions.has(key) || (key === "active" && el.closest("ls-action"))
        : ["pinned", "starred", "locked", "private", "admin"].includes(key);
      requireValid(allowed, "未知条件：" + key);
    }
    if (["ls-search", "ls-dock", "ls-favicon"].includes(tag) || (apiVersion === 1 && ["ls-action", "ls-category"].includes(tag)))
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
  const layouts: Partial<Record<LayoutName, Layout>> = {};
  const components: Partial<Record<ComponentName, DocumentFragment>> = {};
  for (const [key, source] of Object.entries(sources)) {
    const layout = layoutNames.find((name) => layoutPath(name) === key);
    if (layout) {
      requireValid(apiVersion >= 2, "系统布局需要 apiVersion 2");
      layouts[layout] = parseLayout(layout, source);
      continue;
    }
    const name = key as ComponentName;
    requireValid(apiVersion >= 2 && componentNames.includes(name), "不支持的组件：" + key);
    try {
      components[name] = parseComponent(name, source, context);
    } catch (error) {
      throw new Error(componentPath(name) + "：" + (error as Error).message);
    }
  }
  requireValid(classes.size <= 400, "样式类数量超限");
  const docks = root.querySelectorAll("ls-dock");
  requireValid(apiVersion === 1 || docks.length <= 1, "只允许一个 <ls-dock>");
  const dock = docks.length > 0;
  requireValid(dock || hasSettings(root), "自定义导航必须提供 settings 操作");
  requireValid(!components.dock || dock, "使用 dock.html 时请保留 ls-dock");
  return { root, components, layouts, dock, dockClass: docks[0]?.className ?? "", classes, props: context.props, targets: context.targets, canvases: context.canvases };
}

export function restoreTheme(compiled: CompiledTheme, entry?: ReturnType<typeof readScript>) {
  const { classes, ...template } = parseTemplate(compiled.html, compiled.apiVersion, compiled.sources, compiled.assets, entry?.permissions);
  const tokens = parseTokens(compiled.tokens, compiled.apiVersion);
  const systemCSS = compileSystem(compiled.system, compiled.apiVersion, compiled.assets);
  const startup = parseStartup(compiled.startup, compiled.apiVersion, compiled.assets);
  // Never accept executable code from the compiled output cache.
  const script = compiled.apiVersion === 3 ? entry : undefined;
  return { ...compiled, script: script?.script, permissions: script?.permissions ?? [], storageId: script?.storageId, fps: script?.fps,
    settings: script?.settings ?? [], modules: script?.modules,
    startup, tokens, systemCSS, ...template };
}

export type Theme = ReturnType<typeof restoreTheme>;
