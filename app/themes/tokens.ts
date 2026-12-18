import { requireValid } from "./assets.ts";
import type { ThemeVersion } from "./template.ts";

const shadows = {
  none: "none",
  small: "0 4px 16px #10112524",
  medium: "0 12px 36px #10112538",
  large: "0 20px 72px #10112552",
  hard: "0 0 0 3px #14132b, 0 5px 0 3px #14132b99, inset 0 0 0 2px #ffffff14",
};
const colors = ["background", "surface", "text", "muted", "accent", "danger", "border"] as const;
const lengths = { radius: 32, controlRadius: 20, blur: 20, borderWidth: 3 };
type Palette = Partial<Record<typeof colors[number] | keyof typeof lengths, string>> & {
  shadow?: keyof typeof shadows;
};
export type ThemeTokens = Palette & { dark?: Palette };
const hex = /^#[\da-f]{6}$/i;

// Palette fields accept literal values only.
function readPalette(value: unknown, path: string): Palette {
  requireValid(value && typeof value === "object" && !Array.isArray(value), path + " 必须是对象");
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    if (key === "dark" && path === "tokens") continue;
    const field = path + "." + key;
    requireValid(typeof raw === "string", field + " 必须是字符串");
    if (colors.some((name) => name === key)) {
      requireValid(hex.test(raw), field + " 需要六位十六进制颜色");
    } else if (Object.hasOwn(lengths, key)) {
      const max = lengths[key as keyof typeof lengths];
      const min = key === "borderWidth" ? 1 : 0;
      const match = /^(0|[1-9]\d?)px$/.exec(raw);
      requireValid(match && Number(match[1]) >= min && Number(match[1]) <= max,
        field + " 需要 " + min + "–" + max + "px 的整数");
    } else if (key === "shadow") {
      requireValid(Object.hasOwn(shadows, raw), field + " 仅支持 none、small、medium、large、hard");
    } else {
      throw new Error("未知主题变量：" + field);
    }
    result[key] = raw;
  }
  return result;
}

export function parseTokens(value: unknown, apiVersion: ThemeVersion): ThemeTokens | undefined {
  if (apiVersion < 2 || value === undefined) return;
  const base = readPalette(value, "tokens");
  const dark = (value as ThemeTokens).dark;
  if (dark !== undefined) return { ...base, dark: readPalette(dark, "tokens.dark") };
  return base;
}

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const c = parseInt(color.slice(start, start + 2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

export function ink(bg: string) {
  return luminance(bg) > .179 ? "#000000" : "#ffffff";
}

function readable(color: string, bg: string, minimum = 4.5) {
  const a = luminance(color) + .05;
  const b = luminance(bg) + .05;
  return Math.max(a, b) / Math.min(a, b) >= minimum;
}

// Resolve per mode, including when only a radius or a single color was supplied.
export function resolveTokens(tokens: ThemeTokens | undefined, dark: boolean, preference: string, system = false) {
  const { dark: overrides, ...base } = tokens ?? {};
  const p = dark ? { ...base, ...overrides } : base;
  if (!system && !Object.keys(p).length) return;
  const surface = p.surface ?? p.background ?? (dark ? "#1e1e24" : "#ffffff");
  const scheme = ink(surface) === "#ffffff" ? "dark" : "light";
  const dim = scheme === "dark";
  const foreground = (color: string | undefined, fallback: string) =>
    color && readable(color, surface) ? color : readable(fallback, surface) ? fallback : ink(surface);
  const text = foreground(p.text, dim ? "#f6f6f9" : "#202128");
  const muted = foreground(p.muted, dim ? "#c5c6d1" : "#575b69");
  const background = p.background ?? (dim ? "#151619" : "#f8f9fb");
  const accent = p.accent ?? (typeof preference === "string" && hex.test(preference) ? preference : "#6558df");
  const danger = foreground(p.danger, dim ? "#ff949c" : "#bb2339");
  const border = p.border ?? (dim ? "#50515c" : "#c9cbd5");
  return {
    "--md-scheme": scheme,
    "--md-surface": surface,
    "--md-background": readable(text, background) && readable(muted, background) ? background : surface,
    "--md-text": text,
    "--md-muted": muted,
    "--md-border": readable(border, surface, 1.3) ? border : muted,
    "--md-accent": accent,
    "--md-on-accent": ink(accent),
    "--md-active": foreground(accent, dim ? "#bdb5ff" : "#5142c6"),
    "--md-danger": danger,
    "--md-on-danger": ink(danger),
    "--md-radius": p.radius ?? "16px",
    "--md-control-radius": p.controlRadius ?? (p.radius ? Math.round(parseInt(p.radius, 10) / 2) + "px" : "7px"),
    "--md-border-width": p.borderWidth ?? "1px",
    "--md-blur": p.blur ?? "3px",
    "--md-shadow": shadows[p.shadow ?? "medium"],
  };
}

export type ThemeVariables = ReturnType<typeof resolveTokens>;
