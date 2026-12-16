export const maxZip = 1024 * 1024;
export const maxMedia = 8 * maxZip;
export const maxPackage = maxZip + maxMedia;

export function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

const types = new Map([
  ["png", "image/png"], ["webp", "image/webp"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"],
  ["avif", "image/avif"], ["gif", "image/gif"], ["svg", "image/svg+xml"],
  ["woff2", "font/woff2"], ["woff", "font/woff"], ["ttf", "font/ttf"], ["otf", "font/otf"],
  ["mp4", "video/mp4"], ["webm", "video/webm"], ["mp3", "audio/mpeg"], ["ogg", "audio/ogg"],
  ["wav", "audio/wav"],
]);

export function assetType(path: string) {
  const match = /^assets\/[\w-]+\.([a-z0-9]+)$/.exec(path);
  return match && types.get(match[1]);
}

// Images use data URLs. Larger media stay binary until a player mounts.
export type Assets = Record<string, string | Uint8Array>;

export function assetPath(path: string) {
  return path.trim().replace(/^\.\//, "");
}

export function resolveAsset(assets: Assets, path: string, kind: "image" | "video" | "audio") {
  const key = assetPath(path);
  const mime = assetType(key);
  const value = assets[key];
  requireValid(mime && mime.startsWith(kind + "/") && value, "缺少资源或类型不符：" + key.slice(0, 80));
  if (kind === "image") {
    requireValid(typeof value === "string" && value.startsWith("data:" + mime + ";base64,"), "图片缓存无效");
    return value;
  }
  requireValid(value instanceof Uint8Array && value.length > 0 && value.length <= maxMedia, "音视频资源无效");
  return key;
}
