import { requireValid } from "./assets.ts";

const svgTags = new Set([
  "svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "title", "desc",
  "defs", "linearGradient", "radialGradient", "stop",
]);
const attributes = new Set((
  "viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy r rx ry fx fy d points pathLength " +
  "transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin " +
  "stroke-dasharray stroke-dashoffset stroke-miterlimit opacity color vector-effect shape-rendering " +
  "gradientUnits gradientTransform offset stop-color stop-opacity"
).split(" "));
export const svgNamespace = "http://www.w3.org/2000/svg";

// Use the same static subset for inline artwork and for SVG image files.
export function checkSvg(el: Element) {
  const tag = el.localName;
  requireValid(el.namespaceURI === svgNamespace && svgTags.has(tag), "不支持的 SVG 标签：" + tag);
  if (tag === "svg") requireValid(el.children.length, "SVG 需要图形内容");
  if (tag === "title" || tag === "desc") requireValid(!el.children.length, "SVG 描述仅支持文本");
  for (const { name, value } of el.attributes) {
    if (name === "xmlns" && tag === "svg" && value === svgNamespace) continue;
    if (["class", "id", "aria-label", "aria-hidden"].includes(name)) continue;
    requireValid(attributes.has(name), "不支持的 SVG 属性：" + name);
    if (/^(fill|stroke)$/.test(name) && /^url\(#[a-zA-Z][\w-]*\)$/.test(value)) continue;
    requireValid(!/url\s*\(|[\\/:;@{}]/i.test(value), "SVG 不支持外部资源");
  }
}

export function svgImage(source: string) {
  const template = document.implementation.createHTMLDocument().createElement("template");
  template.innerHTML = source.trim().replace(/^<\?xml\s[^?]*\?>\s*/i, "");
  const root = template.content.firstElementChild;
  requireValid(root?.localName === "svg" && template.content.children.length === 1, "需要一个 SVG 根元素");
  const elements = template.content.querySelectorAll("*");
  requireValid(elements.length <= 200, "SVG 最多支持 200 个元素");
  for (const el of elements) {
    checkSvg(el);
    let depth = 0;
    for (let p = el.parentElement; p; p = p.parentElement) requireValid(++depth <= 20, "SVG 嵌套过深");
  }
  root.setAttribute("xmlns", svgNamespace);
  return new TextEncoder().encode(root.outerHTML);
}
