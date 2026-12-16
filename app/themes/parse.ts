import { unzipSync } from "fflate";
import { compile } from "tailwindcss";
import { componentNames, maxZip, parseTemplate, requireValid, type CompiledTheme } from "./template.ts";
export { maxZip };

const media = new Map([
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["jpg", "image/jpeg"],
  ["woff2", "font/woff2"],
]);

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
      if (name === "assets/" || name === "components/") return false;
      requireValid(
        /^(theme\.json|index\.html|style\.css|preview\.webp|assets\/[\w-]+\.(png|webp|jpg|woff2))$/.test(name) ||
          componentNames.some((key) => name === "components/" + key + ".html"),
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
    (meta?.apiVersion === 1 || meta?.apiVersion === 2) &&
      typeof meta.name === "string" && meta.name.trim() && meta.name.length <= 40,
    "请检查主题名和 apiVersion",
  );
  const sources: CompiledTheme["sources"] = {};
  for (const key of componentNames) {
    const file = "components/" + key + ".html";
    if (!files[file]) continue;
    requireValid(meta.apiVersion === 2, "组件模板需要 apiVersion 2");
    sources[key] = read(file);
  }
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
    apiVersion: meta.apiVersion as 1 | 2,
    name: meta.name as string,
    pixelChrome: meta.apiVersion === 1 && meta.chrome === "pixel",
    background,
    sources,
    style,
    html: read("index.html"),
  };
}

export async function parseTheme(bytes: Uint8Array) {
  const { style, ...compiled } = unpack(bytes);
  const { classes, ...template } = parseTemplate(compiled.html, compiled.apiVersion, compiled.sources);
  const tw = await compile(process.env.MARKDOCK_THEME_CSS! + "\n@tailwind utilities;");
  return { ...compiled, ...template, css: tw.build([...classes]) + "\n" + style };
}
