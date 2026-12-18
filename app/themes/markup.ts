import { requireValid, resolveAsset, type Assets } from "./assets.ts";
import { checkSvg, svgNamespace } from "./svg.ts";

const extraTags = new Set((
  "article address figure figcaption h4 h5 h6 ol dl dt dd blockquote pre code kbd samp sub sup mark del ins " +
  "abbr time q cite u s wbr ruby rt bdi bdo details summary progress meter table caption thead tbody tfoot " +
  "tr th td img video audio"
).split(" "));
const specific: Record<string, string[]> = {
  img: ["src", "alt", "width", "height", "loading", "decoding"],
  video: ["src", "poster", "width", "height", "muted", "loop", "autoplay", "playsinline", "controls", "preload"],
  audio: ["src", "controls", "loop", "muted", "preload"],
  details: ["open"],
  time: ["datetime"],
  progress: ["value", "max"],
  meter: ["value", "max", "min", "low", "high", "optimum"],
  th: ["colspan", "rowspan", "scope"],
  td: ["colspan", "rowspan"],
  ol: ["start", "reversed"],
};
const reactNames: Record<string, string> = {
  autoplay: "autoPlay", playsinline: "playsInline", datetime: "dateTime", colspan: "colSpan", rowspan: "rowSpan",
};
const bools = new Set(["open", "muted", "controls", "loop", "autoplay", "playsinline", "reversed"]);
const numbers = new Set(["value", "max", "min", "low", "high", "optimum", "start"]);
const enums: Record<string, string[]> = {
  loading: ["eager", "lazy"], decoding: ["auto", "sync", "async"], preload: ["none", "metadata", "auto"],
  scope: ["row", "col", "rowgroup", "colgroup"], dir: ["ltr", "rtl", "auto"], "aria-hidden": ["true", "false"],
};

// React receives a fresh set of checked props, never HTML or the template's attribute map.
export type NativeProps = Record<string, string | boolean | number | Record<string, string>>;

const inlineProperties = new Set((
  "color background-color opacity width height aspect-ratio object-fit object-position " +
  "min-width max-width min-height max-height margin padding gap border border-radius " +
  "font-size font-weight line-height letter-spacing text-align text-shadow box-shadow " +
  "grid-column grid-row flex align-self justify-self animation-delay animation-duration transition-duration"
).split(" "));

function inlineStyle(text: string) {
  const style: Record<string, string> = {};
  for (const part of text.split(";")) {
    if (!part.trim()) continue;
    const match = /^\s*(--[a-zA-Z][\w-]*|[a-z-]+)\s*:\s*([#\w.%+ /-]+)\s*$/.exec(part);
    requireValid(match && !match[2].includes("/*"), "行内样式仅支持简单值，请将复杂样式写入 style.css");
    requireValid(match[1].startsWith("--") || inlineProperties.has(match[1]), "不支持的行内样式：" + match[1]);
    const key = match[1].startsWith("--") ? match[1] : camelCase(match[1]);
    style[key] = match[2].trim();
  }
  return style;
}

function camelCase(name: string) {
  return name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

export function nativeProps(el: Element, legacyTag: boolean, assets: Assets, ids: Set<string>) {
  const tag = el.localName;
  const svg = el.namespaceURI === svgNamespace;
  if (svg) checkSvg(el);
  else requireValid((legacyTag || extraTags.has(tag)) && !el.closest("svg"), "不支持的标签：" + tag);
  const props: NativeProps = {};
  for (const { name, value } of el.attributes) {
    if (name === "class" || (name === "xmlns" && svg)) continue;
    if (name === "id") {
      requireValid(/^[a-zA-Z][\w-]{0,63}$/.test(value) && !/^(group-|ls-)/.test(value) &&
        !ids.has(value) && !el.closest("ls-groups,ls-menu-items,ls-categories"), "id 重复、保留或用于循环：" + value);
      ids.add(value);
      props.id = value;
    } else if (svg) {
      props[name.startsWith("aria-") ? name : camelCase(name)] = value;
    } else if (name === "style") {
      props.style = inlineStyle(value);
    } else {
      requireValid(["title", "lang", "dir", "aria-label", "aria-hidden"].includes(name) ||
        /^data-[a-z][a-z0-9-]{0,47}$/.test(name) || specific[tag]?.includes(name), "不支持的属性：" + name);
      if (name === "src" || name === "poster") {
        const kind = name === "poster" || tag === "img" ? "image" : tag === "video" ? "video" : "audio";
        props[name] = resolveAsset(assets, value, kind);
      } else if (bools.has(name)) props[reactNames[name] ?? name] = true;
      else if (numbers.has(name)) {
        requireValid(value.trim() && Number.isFinite(Number(value)), "需要数字：" + name);
        props[name] = Number(value);
      } else {
        if (enums[name]) requireValid(enums[name].includes(value), "属性值无效：" + name);
        if (["width", "height", "colspan", "rowspan"].includes(name))
          requireValid(/^[1-9]\d{0,4}$/.test(value), "需要正整数：" + name);
        props[reactNames[name] ?? name] = value;
      }
    }
  }
  if (["img", "audio", "video"].includes(tag)) requireValid(props.src, tag + " 需要包内 src");
  if (tag === "img") props.alt ??= "";
  if (tag === "audio" || tag === "video") {
    requireValid(!el.children.length && !el.closest("ls-groups,ls-menu-items,ls-categories,ls-action,summary"), "音视频不能嵌套元素或放入循环、按钮");
    requireValid(tag !== "audio" || props.controls, "audio 需要 controls");
    requireValid(!props.autoPlay || props.muted, "自动播放的视频必须静音");
    if (tag === "video") props.playsInline = true;
    props.preload ??= "metadata";
  }
  if (tag === "summary") requireValid(el.parentElement?.localName === "details", "summary 需要放在 details 内");
  if (tag === "details") {
    requireValid(el.firstElementChild?.localName === "summary" && !el.closest("ls-bookmark,ls-action,ls-menu-items,summary"),
      "details 应以 summary 开头且不能放入按钮");
  }
  return props;
}
