import { unzipSync } from "fflate";
import { compile } from "tailwindcss";

export const maxZip = 1024 * 1024;
const tags = new Set(
  "div main header footer section nav aside h1 h2 h3 p span strong em small b i ul li br hr".split(" "),
);
const actions = new Set("all starred categories sort settings login add-bookmark add-category".split(" "));
const slots = new Set(
  "ls-search ls-action ls-groups ls-category ls-bookmark ls-favicon ls-dock ls-if".split(" "),
);
const media = new Map([
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["jpg", "image/jpeg"],
  ["woff2", "font/woff2"],
]);

function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

export function encode(bytes: Uint8Array) {
  let value = "";
  for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}

export function unpack(bytes: Uint8Array) {
  requireValid(bytes.length <= maxZip, "压缩包不能超过 1 MiB");
  const seen = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size }) {
      requireValid(!seen.has(name) && seen.size < 40, "文件重名或超过 40 个文件");
      seen.add(name);
      total += Math.max(originalSize, size);
      requireValid(total <= 3 * maxZip, "解压后不能超过 3 MiB");
      if (name === "assets/") return false;
      requireValid(
        /^(theme\.json|index\.html|style\.css|preview\.webp|assets\/[\w-]+\.(png|webp|jpg|woff2))$/.test(
          name,
        ),
        "不支持的文件：" + name.slice(0, 80),
      );
      if (!name.startsWith("assets/") && name !== "preview.webp")
        requireValid(originalSize <= 64 * 1024 && size <= 64 * 1024, "单个文本文件不能超过 64 KiB");
      return true;
    },
  });
  function read(name: string) {
    requireValid(files[name], "缺少 " + name);
    return new TextDecoder("utf-8", { fatal: true }).decode(files[name]);
  }
  const meta = JSON.parse(read("theme.json"));
  requireValid(
    meta?.apiVersion === 1 && typeof meta.name === "string" && meta.name.trim() && meta.name.length <= 40,
    "请检查主题名和 apiVersion",
  );
  const css = read("style.css");
  requireValid(
    !/\\|@import|javascript\s*:|expression\s*\(|image-set\s*\(|<\/?style/i.test(css),
    "样式不支持外部资源、脚本或转义字符",
  );
  const urls = new Map<string, string>();
  let expanded = 0;
  const style = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (_, quote, path: string) => {
    const name = path.trim().replace(/^\.\//, "");
    requireValid(name.startsWith("assets/") && files[name], "仅允许引用 assets/ 内的图片和字体");
    if (!urls.has(name))
      urls.set(name, "data:" + media.get(name.split(".").pop()!) + ";base64," + encode(files[name]));
    const data = urls.get(name)!;
    expanded += data.length;
    requireValid(expanded <= 6 * maxZip, "样式中的资源引用过多");
    return 'url("' + data + '")';
  });
  const color = meta.startup?.background;
  const background = typeof color === "string" && /^#[\da-f]{6}$/i.test(color) ? color : undefined;
  return {
    name: meta.name as string,
    pixelChrome: meta.chrome === "pixel",
    background,
    style,
    html: read("index.html"),
  };
}

export async function parseTheme(bytes: Uint8Array) {
  const { name, pixelChrome, background, style, html } = unpack(bytes);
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
        actions.has(key) && !el.closest("ls-bookmark,ls-groups"),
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
  const dock = !!root.querySelector("ls-dock");
  requireValid(
    dock ||
      Array.from(root.querySelectorAll('ls-action[name="settings"]')).some((el) => !el.closest("ls-if")),
    "自定义导航必须提供 settings 操作",
  );
  const tw = await compile(process.env.MARKDOCK_THEME_CSS! + "\n@tailwind utilities;");
  return { name, root, dock, pixelChrome, background, css: tw.build([...classes]) + "\n" + style };
}
export type Theme = Awaited<ReturnType<typeof parseTheme>>;
