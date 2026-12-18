import { unzipSync } from "fflate";
import { requireValid } from "../assets.ts";
import { scriptBytes, validSource } from "./protocol.ts";

export function readScript(meta: { apiVersion: number; script?: unknown }, file?: Uint8Array) {
  if (meta.apiVersion !== 3) {
    requireValid(!file, "theme.js 需要 apiVersion 3");
    return;
  }
  const script = meta.script;
  if (script === undefined && !file) return;
  requireValid(script && typeof script === "object" && "entry" in script && script.entry === "theme.js" &&
    Object.keys(script).every((key) => key === "entry" || key === "permissions"),
    "请在 script.entry 声明唯一入口 theme.js");
  requireValid(!("permissions" in script) || (Array.isArray(script.permissions) && !script.permissions.length),
    "当前版本不支持申请脚本权限");
  requireValid(file, "缺少 theme.js");
  requireValid(file.length <= scriptBytes, "theme.js 不能超过 64 KiB");
  const source = new TextDecoder("utf-8", { fatal: true }).decode(file);
  requireValid(validSource(source), "theme.js 包含无效字符");
  return source;
}

// Re-read only the manifest and entry. The compiled cache is never a script authority.
export function restoreScript(bytes: Uint8Array) {
  const seen = new Set<string>();
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size }) {
      requireValid(!seen.has(name) && seen.size < 72, "主题文件列表无效");
      seen.add(name);
      if (name !== "theme.json" && name !== "theme.js") return false;
      requireValid(originalSize <= scriptBytes && size <= scriptBytes, "主题文本文件过大");
      return true;
    },
  });
  const meta = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(files["theme.json"]));
  requireValid(meta?.apiVersion === 3, "脚本版本不匹配");
  return readScript(meta, files["theme.js"]);
}
