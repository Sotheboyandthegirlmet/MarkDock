import { unzipSync } from "fflate";
import { compile } from "tailwindcss";
import { componentNames, componentPath, isThemeVersion, parseTemplate, type CompiledTheme } from "./template.ts";
import { readScript } from "./sandbox/script.ts";
import { assetPath, assetType, maxMedia, maxPackage, maxZip, requireValid, type Assets } from "./assets.ts";
import { svgImage } from "./svg.ts";
import { parseTokens } from "./tokens.ts";
import { compileSystem } from "./system.ts";
import { parseStartup, startupColor } from "./startupConfig.ts";
import { layoutNames, layoutPath } from "./layouts.ts";
export { maxZip };

export function encode(bytes: Uint8Array) {
  let value = "";
  for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}

export function unpack(bytes: Uint8Array) {
  requireValid(bytes.length <= maxPackage, "压缩包不能超过 9 MiB（普通文件 1 MiB，音视频额外 8 MiB）");
  const seen = new Set<string>();
  let total = 0;
  let mediaSize = 0;
  let mediaCompressed = 0;
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size }) {
      requireValid(!seen.has(name) && seen.size < 72, "文件重名或超过 72 个文件");
      seen.add(name);
      const mime = assetType(name);
      if (mime && /^(video|audio)\//.test(mime)) {
        mediaSize += Math.max(originalSize, size);
        mediaCompressed += size;
        requireValid(mediaSize <= maxMedia, "音视频合计不能超过 8 MiB");
      } else {
        total += Math.max(originalSize, size);
        requireValid(total <= 3 * maxZip, "普通文件解压后不能超过 3 MiB");
      }
      if (["assets/", "components/", "dialogs/", "states/"].includes(name)) return false;
      requireValid(
        mime || /^(theme\.json|theme\.js|index\.html|style\.css|preview\.webp)$/.test(name) ||
          componentNames.some((key) => name === componentPath(key)) ||
          layoutNames.some((key) => name === layoutPath(key)),
        "不支持的文件：" + name.slice(0, 80),
      );
      if ((!mime && name !== "preview.webp") || mime === "image/svg+xml")
        requireValid(originalSize <= 64 * 1024 && size <= 64 * 1024, "单个文本文件不能超过 64 KiB");
      return true;
    },
  });
  requireValid(bytes.length - mediaCompressed <= maxZip, "除音视频外，压缩包不能超过 1 MiB");
  function read(name: string) {
    requireValid(files[name], "缺少 " + name);
    return new TextDecoder("utf-8", { fatal: true }).decode(files[name]);
  }
  const meta = JSON.parse(read("theme.json"));
  requireValid(
    isThemeVersion(meta?.apiVersion) &&
      typeof meta.name === "string" && meta.name.trim() && meta.name.length <= 40,
    "请检查主题名和 apiVersion",
  );
  const script = readScript(meta, files["theme.js"], bytes);
  const sources: CompiledTheme["sources"] = {};
  const assets: Assets = {};
  for (const [name, file] of Object.entries(files)) {
    const mime = assetType(name);
    if (!mime) continue;
    requireValid(meta.apiVersion >= 2 || /\.(png|webp|jpg|woff2)$/.test(name), "新增资源格式需要 apiVersion 2");
    if (mime === "image/svg+xml") {
      try {
        files[name] = svgImage(read(name));
      } catch (error) {
        throw new Error(name + "：" + (error as Error).message);
      }
    }
    if (/^(image|font)\//.test(mime)) assets[name] = "data:" + mime + ";base64," + encode(files[name]);
    if (/^(audio|video)\//.test(mime)) assets[name] = file;
  }
  for (const key of componentNames) {
    const file = componentPath(key);
    if (!files[file]) continue;
    requireValid(meta.apiVersion >= 2, "组件模板需要 apiVersion 2");
    sources[key] = read(file);
  }
  for (const name of layoutNames) {
    const file = layoutPath(name);
    if (!files[file]) continue;
    requireValid(meta.apiVersion >= 2, "系统布局需要 apiVersion 2");
    sources[file] = read(file);
  }
  const css = read("style.css");
  requireValid(
    !/\\|@import|javascript\s*:|expression\s*\(|<\/?style/i.test(css),
    "样式不支持外部资源、脚本或转义字符",
  );
  const urls: string[] = [];
  let expanded = 0;
  const checked = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (_, quote, path: string) => {
    const name = assetPath(path);
    const mime = assetType(name);
    requireValid(mime && /^(image|font)\//.test(mime) && files[name], "仅允许引用 assets/ 内的图片和字体");
    const data = assets[name] as string;
    expanded += data.length;
    requireValid(expanded <= 6 * maxZip, "样式中的资源引用过多");
    urls.push('url("' + data + '")');
    return "\0";
  });
  requireValid(!css.includes("\0") && !/url\s*\(/i.test(checked), "请检查 CSS 资源路径");
  // Only literal, already resolved local URL candidates. No string or var() sources.
  const sets = checked.replace(/image-set\(\s*\0\s+[\d.]+x(?:\s*,\s*\0\s+[\d.]+x)*\s*\)/gi, "");
  requireValid(!/image-set\s*\(/i.test(meta.apiVersion >= 2 ? sets : checked), "image-set 仅支持本地 url() 和倍率");
  let index = 0;
  const style = checked.replace(/\0/g, () => urls[index++]);
  const color = meta.startup?.background;
  const background = typeof color === "string" && startupColor.test(color) ? color : undefined;
  const startup = parseStartup(meta.startup, meta.apiVersion, assets);
  return {
    apiVersion: meta.apiVersion as CompiledTheme["apiVersion"],
    script: script?.script,
    permissions: script?.permissions ?? [],
    storageId: script?.storageId,
    fps: script?.fps,
    name: meta.name as string,
    pixelChrome: meta.apiVersion === 1 && meta.chrome === "pixel",
    tokens: parseTokens(meta.tokens, meta.apiVersion),
    system: meta.apiVersion >= 2 ? meta.system : undefined,
    systemCSS: compileSystem(meta.system, meta.apiVersion, assets),
    background,
    startup,
    sources,
    assets,
    style,
    html: read("index.html"),
  };
}

export async function parseTheme(bytes: Uint8Array) {
  const { style, ...compiled } = unpack(bytes);
  const { classes, ...template } = parseTemplate(compiled.html, compiled.apiVersion, compiled.sources, compiled.assets, compiled.permissions);
  const tw = await compile(process.env.MARKDOCK_THEME_CSS! + "\n@tailwind utilities;");
  return { ...compiled, ...template, css: tw.build([...classes]) + "\n" + style };
}
