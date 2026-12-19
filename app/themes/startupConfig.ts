import { assetType, requireValid, resolveAsset, type Assets } from "./assets.ts";
import type { ThemeVersion } from "./template.ts";

export const periods = ["morning", "afternoon", "evening", "night"] as const;
export const sizes = { cover: "cover", contain: "contain", stretch: "100% 100%", height: "auto 100%" };
export const startupColor = /^#[\da-f]{6}$/i;
export const maxDuration = 300;
export const maxStartupBytes = 256 * 1024;
export const startupImage = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

type Scene = {
  background?: string;
  image?: string;
  backgroundSize?: keyof typeof sizes;
  backgroundPosition?: [number, number];
  gradient?: string[];
  pixelated?: boolean;
  brightness?: number;
  saturation?: number;
  skeleton?: { panel?: string; card?: string };
};
type Mode = Scene & { periods?: Partial<Record<typeof periods[number], Scene>> };
export type Startup = Mode & {
  dark?: Mode;
  narrow?: Scene;
  transition?: { duration: number };
};

function fields(value: unknown, path: string, allowed: string[]) {
  requireValid(value && typeof value === "object" && !Array.isArray(value), path + " 必须是对象");
  for (const key of Object.keys(value)) requireValid(allowed.includes(key), "未知启动配置：" + path + "." + key);
}

// Only raster poster formats can cross from a package into the host's first paint.
// Keep one copy of each image, even if several periods share the same background.
export function startupImages(config: Startup, assets: Assets) {
  const images: Record<string, string> = {};
  let bytes = 0;
  const modes: (Mode | undefined)[] = [config, config.dark, config.narrow];
  for (const mode of modes) {
    if (!mode) continue;
    for (const { image } of [mode, ...Object.values(mode.periods ?? {})]) {
      if (!image || Object.hasOwn(images, image)) continue;
      requireValid(/^image\/(png|jpeg|webp)$/.test(assetType(image) || ""), "startup.image 只支持包内 PNG、JPG 或 WebP 图片");
      const data = resolveAsset(assets, image, "image");
      requireValid(startupImage.test(data), "startup.image 图片缓存无效");
      const length = data.length - data.indexOf(",") - 1;
      requireValid(length % 4 === 0, "startup.image 图片缓存无效");
      bytes += length / 4 * 3 - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
      requireValid(bytes <= maxStartupBytes, "启动图片合计不能超过 256 KiB");
      images[image] = data;
    }
  }
  return images;
}

export function parseStartup(value: unknown, apiVersion: ThemeVersion, assets: Assets): Startup | undefined {
  if (apiVersion < 2 || value === undefined) return;
  // Existing packages could supply an invalid standalone background and still load.
  if (value === null || typeof value !== "object" || Array.isArray(value)) return;
  if (Object.keys(value).every(name => name === "background")) return;
  const config = value as Startup;
  function scene(item: Scene, path: string, extra: string[] = []) {
    fields(item, path, ["background", "image", "backgroundSize", "backgroundPosition", "gradient",
      "pixelated", "brightness", "saturation", "skeleton", ...extra]);
    const color = (x: unknown) => typeof x === "string" && startupColor.test(x);
    const percent = (x: number) => Number.isInteger(x) && x >= 0 && x <= 100;
    if (item.background !== undefined) requireValid(color(item.background), path + ".background 需要六位十六进制颜色");
    if (item.image !== undefined) requireValid(typeof item.image === "string" && assetType(item.image), path + ".image 需要 assets/ 下的图片路径");
    if (item.backgroundSize !== undefined) requireValid(typeof item.backgroundSize === "string" &&
      Object.hasOwn(sizes, item.backgroundSize), path + ".backgroundSize 不支持该尺寸");
    const pos = item.backgroundPosition;
    if (pos !== undefined) requireValid(Array.isArray(pos) && pos.length === 2 && pos.every(percent),
      path + ".backgroundPosition 需要两个 0–100 的整数");
    const gradient = item.gradient;
    if (gradient !== undefined) requireValid(Array.isArray(gradient) && gradient.length >= 2 &&
      gradient.length <= 4 && gradient.every(color), path + ".gradient 需要 2–4 个六位十六进制颜色");
    if (item.pixelated !== undefined) requireValid(typeof item.pixelated === "boolean", path + ".pixelated 需要布尔值");
    for (const name of ["brightness", "saturation"] as const) {
      const n = item[name];
      if (n !== undefined) requireValid(percent(n), path + "." + name + " 需要 0–100 的整数");
    }
    if (item.skeleton !== undefined) {
      fields(item.skeleton, path + ".skeleton", ["panel", "card"]);
      for (const [key, c] of Object.entries(item.skeleton)) {
        requireValid(color(c), path + ".skeleton." + key + " 需要六位十六进制颜色");
      }
    }
  }
  function mode(item: Mode, path: string, extra: string[] = []) {
    scene(item, path, ["periods", ...extra]);
    if (item.periods !== undefined) {
      fields(item.periods, path + ".periods", [...periods]);
      for (const [period, override] of Object.entries(item.periods)) scene(override, path + ".periods." + period);
    }
  }
  mode(config, "startup", ["dark", "narrow", "transition"]);
  if (config.dark !== undefined) mode(config.dark, "startup.dark");
  if (config.narrow !== undefined) scene(config.narrow, "startup.narrow");
  if (config.transition !== undefined) {
    fields(config.transition, "startup.transition", ["duration"]);
    const ms = config.transition.duration;
    requireValid(Number.isInteger(ms) && ms >= 0 && ms <= maxDuration,
      "startup.transition.duration 需要 0–" + maxDuration + " 的整数毫秒");
  }
  startupImages(config, assets);
  return config;
}
