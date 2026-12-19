import { assetType, maxZip, requireValid, type Assets } from "./assets.ts";
import { ink } from "./tokens.ts";
import type { ThemeVersion } from "./template.ts";

// ZIPs supply neither selectors nor CSS source to the host. Keep this map independent
// of the iframe API and regenerate every declaration on cache hits too.
const parts = new Map(Object.entries({
  dialog: "dialog",
  backdrop: "dialog::backdrop",
  form: "dialog form",
  title: "dialog h2",
  label: "dialog form label",
  hint: "dialog :is(p:not([role]),small)",
  input: 'dialog input:not([type="checkbox"],[type="radio"],[type="file"],[type="hidden"])',
  select: "dialog select",
  checkbox: 'dialog input[type="checkbox"]',
  button: "dialog button:where(:not(.swatches button))",
  close: "dialog .dialogTitle button",
  primary: "dialog .primary:not(.red)",
  cancel: "dialog .buttons button:not(.primary,.danger)",
  danger: "dialog .buttons :is(.danger,.red)",
  row: "dialog .sortRow",
  option: "dialog :is(.themeChoices button,.symbols label,.settingsEntry,.themeFiles label,.themeFiles button)",
  toggle: "dialog .toggle",
  icon: "dialog svg",
  footer: "dialog .buttons",
  alert: 'p[role="alert"]',
  toast: ".toast",
  preview: ".previewBar",
  previewButton: ".previewBar button",
  exit: ".themeExit",
}));
const dialogs = new Set("bookmark category sort settings site login logout unlock deleteBookmark deleteCategory copy".split(" "));
const states = new Map(Object.entries({
  hover: ":hover:not(:disabled)", focus: ":focus-within", active: ":active:not(:disabled)",
  disabled: ":is(:disabled,:has(:disabled))", selected: ':is(:checked,[aria-pressed="true"],:has(:checked))',
}));
const interactive = new Set("input select checkbox button close primary cancel danger row option toggle previewButton exit".split(" "));
const panels = new Set(["dialog", "preview", "toast", "exit"]);
const fonts = ["system-ui", "sans-serif", "serif", "monospace"];
const motion = new Map(Object.entries({
  none: "none", fade: "translateY(0)", rise: "translateY(14px)", slide: "translateX(18px)", zoom: "scale(.94)",
}));
const sizes = {
  fontSize: [12, 24], letterSpacing: [0, 3], borderRadius: [0, 40], borderWidth: [1, 4],
  gap: [4, 32], padding: [4, 40], paddingInline: [4, 32], width: [300, 960],
  height: [32, 64], size: [16, 28], blur: [0, 20], duration: [0, 400], transition: [0, 400],
};
const color = /^#[\da-f]{6}$/i;
const gradient = /^linear-gradient\((\d{1,3})deg, *(#[\da-fA-F]{6}), *(#[\da-fA-F]{6})\)$/;
const shadow = /^(?:none|-?\d{1,2}px -?\d{1,2}px \d{1,2}px (?:-?\dpx )?#[\da-fA-F]{6}(?:[\da-fA-F]{2})?)$/;

function record(value: unknown, path: string): asserts value is Record<string, unknown> {
  requireValid(value && typeof value === "object" && !Array.isArray(value), path + " 必须是对象");
}

function length(key: keyof typeof sizes, raw: string, field: string) {
  const [min, max] = sizes[key];
  const unit = key === "duration" || key === "transition" ? "ms" : "px";
  const n = parseInt(raw, 10);
  requireValid(n >= min && n <= max && raw === n + unit, field + " 需要 " + min + "–" + max + unit);
  return raw;
}

// Always finish at the normal position and full opacity. The dialog replays
// these same frames backwards on dismissal.
function keyframes(frames: unknown[], field: string) {
  requireValid(frames.length >= 1 && frames.length <= 6, field + " 需要 1–6 个关键帧");
  return frames.map((frame, i) => {
    record(frame, field);
    const { x = 0, y = 0, scale = 1, opacity = 1 } = frame;
    requireValid(Object.keys(frame).every((k) => ["x", "y", "scale", "opacity"].includes(k)) &&
      typeof x === "number" && Math.abs(x) <= 32 && typeof y === "number" && Math.abs(y) <= 32 &&
      typeof scale === "number" && scale >= .85 && scale <= 1.05 &&
      typeof opacity === "number" && opacity >= 0 && opacity <= 1, field + " 第 " + (i + 1) + " 帧无效");
    return Math.round(i * 100 / frames.length) + "%{opacity:" + opacity +
      ";transform:var(--md-rest,translateX(0)) translate(" + x + "px," + y + "px) scale(" + scale + ")}";
  }).join("");
}

export function compileSystem(system: unknown, version: ThemeVersion, assets: Assets) {
  if (version < 2 || system === undefined) return "";
  record(system, "system");
  const resources = new Map<string, string>();
  let definitions = "";
  let animations = 0;
  let total = 0;
  function resource(path: string, kind: "image" | "font", field: string) {
    const mime = assetType(path);
    const value = assets[path];
    const prefix = "data:" + mime + ";base64,";
    requireValid(mime?.startsWith(kind + "/") && typeof value === "string" && value.startsWith(prefix),
      field + " 需要包内" + (kind === "font" ? "字体" : "图片"));
    const previous = resources.get(path);
    if (previous) return previous;
    total += value.length;
    requireValid(total <= 6 * maxZip && /^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(prefix.length)), field + " 资源无效或超限");
    const id = resources.size;
    const name = kind === "font" ? "MarkDockLocal" + id : "--md-image-" + id;
    const url = 'url("' + value + '")';
    definitions += kind === "font"
      ? "@font-face{font-family:" + name + ";src:" + url + ";font-display:swap}"
      : "#md-system{" + name + ":" + url + "}";
    resources.set(path, name);
    return name;
  }

  function property(part: string, key: string, raw: unknown, field: string): string {
    const control = interactive.has(part);
    const panel = panels.has(part);
    if (panel && key === "motion" && Array.isArray(raw)) {
      const name = "md-enter-" + animations++;
      definitions += "@keyframes " + name + "{" + keyframes(raw, field) + "}";
      return "--md-enter:" + name;
    }
    requireValid(typeof raw === "string", field + " 必须是字符串");
    const css = key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
    if (part === "backdrop") {
      if (key === "background" && /^#[\da-f]{6}(?:[\da-f]{2})?$/i.test(raw)) return "background:" + raw;
      if (key === "blur") return "backdrop-filter:blur(" + length(key, raw, field) + ")";
    } else if (part === "icon" || part === "checkbox") {
      if (key === "size") {
        const size = length(key, raw, field);
        return "width:" + size + ";height:" + size;
      }
      if (key === "strokeWidth" && part === "icon" && /^[123](\.5)?$/.test(raw)) return "stroke-width:" + raw;
      if (key === "accentColor" && part === "checkbox" && color.test(raw)) return "accent-color:" + raw;
    } else {
      if (key === "fontFamily") {
        if (raw === "rounded") return "font-family:ui-rounded,system-ui,sans-serif";
        if (fonts.includes(raw)) return "font-family:" + raw;
        return "font-family:" + resource(raw, "font", field) + ",system-ui,sans-serif";
      }
      if (key === "fontWeight" && /^[4-8]00$/.test(raw)) return css + ":" + raw;
      if (key === "lineHeight" && /^1\.[2-9]$/.test(raw)) return css + ":" + raw;
      if (key === "fontSize" || key === "letterSpacing") return css + ":" + length(key, raw, field);
      if (key === "width" && part === "dialog") return "width:min(94vw," + length(key, raw, field) + ")";
      if (key === "gap" && ["form", "footer", "preview", "label"].includes(part)) return "gap:" + length(key, raw, field);
      if (key === "padding" && ["form", "toast", "alert", "preview"].includes(part))
        return "padding:min(5vw," + length(key, raw, field) + ") min(7vw," + raw + ")";
      if (control && (key === "height" || key === "paddingInline")) {
        const value = length(key, raw, field);
        return key === "height" ? "min-height:" + value + ";height:auto" : css + ":min(4vw," + value + ")";
      }
      if (panel || control || part === "alert") {
        if (key === "borderRadius" || key === "borderWidth") return css + ":" + length(key, raw, field);
        if (key === "borderColor" && color.test(raw)) return css + ":" + raw;
        if (key === "borderStyle" && ["solid", "dashed", "dotted", "double"].includes(raw)) return css + ":" + raw;
        if (key === "boxShadow" && shadow.test(raw)) return css + ":" + raw;
      }
      if (key === "background" && ["primary", "cancel", "close", "input", "select", "row", "exit", "previewButton", "option"].includes(part)) {
        const match = gradient.exec(raw);
        requireValid(color.test(raw) || (match && Number(match[1]) <= 360 && ink(match[2]) === ink(match[3])),
          field + " 需要纯色或两端适合同一文字颜色的线性渐变");
        const text = ink(match?.[2] ?? raw);
        return "background-color:" + (match?.[2] ?? raw) + ";background-image:" + (match ? raw : "none") +
          ";color:" + text + ";color-scheme:" + (text === "#ffffff" ? "dark" : "light");
      }
      if (key === "image" && part === "dialog") {
        if (raw === "none") return "background-image:none";
        const match = gradient.exec(raw);
        const image = match && Number(match[1]) <= 360 ? raw : "var(" + resource(raw, "image", field) + ")";
        return "background-image:linear-gradient(var(--md-veil),var(--md-veil))," + image + ";background-size:cover;background-position:center";
      }
      if (key === "motion" && panel && motion.has(raw))
        return "--md-from:" + motion.get(raw) + ";--md-enter:" + (raw === "none" ? "none" : "md-enter");
      if (key === "duration" && panel) return "--md-duration:" + length(key, raw, field);
      if (key === "transition" && control) return "transition-duration:" + length(key, raw, field);
      if (key === "easing" && panel && ["linear", "ease", "ease-in", "ease-out", "ease-in-out"].includes(raw))
        return "--md-easing:" + raw;
    }
    throw new Error(field + " 不支持此属性或取值");
  }

  function rules(group: unknown, path: string, dark: boolean) {
    record(group, path);
    let result = "";
    for (const [rule, values] of Object.entries(group)) {
      if (path === "system" && ["dark", "tablet", "mobile"].includes(rule)) continue;
      if (path === "system.dark" && ["tablet", "mobile"].includes(rule)) continue;
      const field = path + "." + rule;
      record(values, field);
      const match = /^(?:(\w+)\.)?(\w+)(?::(\w+))?$/.exec(rule);
      requireValid(match, "无效系统组件：" + field);
      const [, scope, part, state] = match;
      let target = parts.get(part);
      requireValid(target && (!scope || (dialogs.has(scope) && target.startsWith("dialog"))), "未知系统组件：" + field);
      if (scope) target = target.replace("dialog", 'dialog[data-modal="' + scope + '"]');
      if (state) {
        requireValid(interactive.has(part) && states.has(state), "未知控件状态：" + field);
        target += states.get(state);
      }
      const declarations = Object.entries(values).map(([key, raw]) => property(part, key, raw, field + "." + key));
      if (declarations.length)
        result += "#md-system" + (dark ? '[data-dark="true"]' : "") + " " + target + "{" + declarations.join(";") + "}\n";
    }
    return result;
  }

  function mode(group: unknown, path: string, dark: boolean) {
    record(group, path);
    let css = rules(group, path, dark);
    for (const [name, width] of [["tablet", 960], ["mobile", 540]] as const) {
      if (group[name] !== undefined)
        css += "@media(max-width:" + width + "px){" + rules(group[name], path + "." + name, dark) + "}";
    }
    return css;
  }

  let css = mode(system, "system", false);
  if (system.dark !== undefined) css += mode(system.dark, "system.dark", true);
  return definitions + css;
}
