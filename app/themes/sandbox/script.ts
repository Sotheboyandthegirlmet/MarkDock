import { unzipSync } from "fflate";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { requireValid } from "../assets.ts";
import { scriptBytes, validPermissions, validSource } from "./protocol.ts";

export function readScript(meta: { apiVersion: number; script?: unknown }, file: Uint8Array | undefined, bytes: Uint8Array) {
  if (meta.apiVersion !== 3) {
    requireValid(!file, "theme.js 需要 apiVersion 3");
    return;
  }
  const script = meta.script;
  if (script === undefined && !file) return;
  requireValid(script && typeof script === "object" && "entry" in script && script.entry === "theme.js" &&
    Object.keys(script).every((key) => key === "entry" || key === "permissions" || key === "fps"),
    "请在 script.entry 声明唯一入口 theme.js");
  const permissions = "permissions" in script ? script.permissions : [];
  requireValid(validPermissions(permissions), "脚本权限未知或重复");
  const fps = "fps" in script ? script.fps : undefined;
  requireValid(fps === undefined || (permissions.includes("canvas") && (fps === 30 || fps === 60)),
    "script.fps 需要 canvas 权限，且只能是 30 或 60");
  requireValid(file, "缺少 theme.js");
  requireValid(file.length <= scriptBytes, "theme.js 不能超过 64 KiB");
  const source = new TextDecoder("utf-8", { fatal: true }).decode(file);
  requireValid(validSource(source), "theme.js 包含无效字符");
  // The cache checksum is not an identity. Hash the original ZIP even on HTTP LAN origins.
  const storageId = permissions.includes("storage") ? bytesToHex(sha256(bytes)) : undefined;
  return { script: source, permissions, storageId, fps };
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
  return readScript(meta, files["theme.js"], bytes);
}
