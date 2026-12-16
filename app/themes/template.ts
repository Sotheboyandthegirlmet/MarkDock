export const maxZip = 1024 * 1024;
const tags = new Set(
  "div main header footer section nav aside h1 h2 h3 p span strong em small b i ul li br hr".split(" "),
);
const actions = new Set("all starred categories sort settings login add-bookmark add-category".split(" "));
const extraActions = new Set(["search", "toggle-dark", "add"]);
const slots = new Set(
  "ls-search ls-action ls-groups ls-category ls-bookmark ls-favicon ls-dock ls-if".split(" "),
);

export function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

export type CompiledTheme = {
  apiVersion: 1 | 2;
  name: string;
  pixelChrome: boolean;
  background?: string;
  html: string;
  css: string;
};

export function parseTemplate(html: string, apiVersion: 1 | 2) {
  // Read an inert template. Only the allowlisted fields below are used to create React elements.
  const template = document.implementation.createHTMLDocument().createElement("template");
  template.innerHTML = html;
  const root = template.content;
  const elements = root.querySelectorAll("*");
  const classes = new Set<string>();
  requireValid(elements.length <= 200, "模板最多支持 200 个元素");
  for (const el of elements) {
    const tag = el.localName;
    requireValid(tags.has(tag) || slots.has(tag), "不支持的标签：" + tag);
    for (const attr of el.attributes)
      requireValid(
        attr.name === "class" || (attr.name === "name" && (tag === "ls-action" || tag === "ls-if")),
        "不支持的属性：" + attr.name,
      );
    for (const token of el.classList) {
      requireValid(
        /^[\w:/.-]{1,96}$/.test(token) && token.split(":").length <= 5,
        "请使用普通 Tailwind 类或自定义 CSS 类",
      );
      classes.add(token);
    }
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
    let depth = 0;
    for (let p = el.parentElement; p; p = p.parentElement) requireValid(++depth <= 20, "模板嵌套过深");
  }
  for (const tag of ["ls-search", "ls-groups", "ls-category", "ls-bookmark"])
    requireValid(root.querySelectorAll(tag).length === 1, "需要且只能有一个 <" + tag + ">");
  requireValid(classes.size <= 400, "样式类数量超限");
  const docks = root.querySelectorAll("ls-dock");
  requireValid(apiVersion === 1 || docks.length <= 1, "只允许一个 <ls-dock>");
  const dock = docks.length > 0;
  requireValid(
    dock ||
      Array.from(root.querySelectorAll('ls-action[name="settings"]')).some((el) => !el.closest("ls-if")),
    "自定义导航必须提供 settings 操作",
  );
  return { root, dock, dockClass: docks[0]?.className ?? "", classes };
}

export function restoreTheme(compiled: CompiledTheme) {
  const { root, dock, dockClass } = parseTemplate(compiled.html, compiled.apiVersion);
  return { ...compiled, root, dock, dockClass };
}

export type Theme = ReturnType<typeof restoreTheme>;
