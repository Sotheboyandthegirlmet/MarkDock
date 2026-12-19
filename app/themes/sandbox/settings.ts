import { requireValid } from "../assets.ts";
import { validName, type Settings } from "./protocol.ts";

type Base = { key: string; label: string };
export type Setting = Base & (
  | { type: "switch"; default: boolean }
  | { type: "color"; default: string }
  | { type: "slider"; min: number; max: number; step: number; default: number }
);

function accepts(field: Setting, value: unknown): value is Settings[string] {
  if (field.type === "switch") return typeof value === "boolean";
  if (field.type === "color") return typeof value === "string" && /^#[a-fA-F0-9]{6}$/.test(value);
  return typeof value === "number" && Number.isFinite(value) && value >= field.min && value <= field.max &&
    Math.abs((value - field.min) / field.step - Math.round((value - field.min) / field.step)) < 1e-7;
}

export function parseSettings(raw: unknown): Setting[] {
  if (raw === undefined) return [];
  requireValid(Array.isArray(raw) && raw.length <= 24, "settings 最多支持 24 项");
  const keys = new Set<string>();
  return raw.map(field => {
    requireValid(field && typeof field === "object" && validName(field.key) && !keys.has(field.key) &&
      typeof field.label === "string" && field.label.trim() && field.label.length <= 40 &&
      ["switch", "slider", "color"].includes(field.type), "主题设置名称重复、标签或类型无效");
    keys.add(field.key);
    const slider = field.type === "slider";
    const allowed = ["key", "type", "label", "default", ...(slider ? ["min", "max", "step"] : [])];
    requireValid(Object.keys(field).every(key => allowed.includes(key)), "主题设置存在未知字段");
    if (slider) {
      const { min, max, step = 1 } = field;
      requireValid([min, max, step].every(Number.isFinite) && min >= -1e6 && max <= 1e6 && min < max &&
        step >= 0.0001 && step <= max - min && (max - min) / step <= 100000, "滑块范围或步长无效");
      field = { ...field, step };
    }
    requireValid(accepts(field, field.default), "主题设置默认值无效：" + field.key);
    return field;
  });
}

export function settingValues(fields: Setting[], saved?: string | null): Settings {
  let data: unknown;
  try { if (saved && saved.length <= 4096) data = JSON.parse(saved); } catch { /* Use the defaults. */ }
  return Object.fromEntries(fields.map(field => {
    const value = data && typeof data === "object" && Object.hasOwn(data, field.key)
      ? (data as Settings)[field.key] : undefined;
    return [field.key, accepts(field, value) ? value : field.default];
  }));
}
