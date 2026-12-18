export type CanvasSize = { width: number; height: number };
type CanvasLayer = "background" | "foreground";
export type CanvasSpec = CanvasSize & { name: string; layer?: CanvasLayer; auto?: true };
export type CanvasDeclaration = CanvasSpec | { name: string; layer: CanvasLayer; auto: true; width?: never; height?: never };
export const maxCanvases = 4;
export const maxSide = 4096;
export const maxPixels = 4 * 1024 * 1024;
export const maxCommands = 1024;
export const maxDepth = 16;
export const maxStops = 16;
export const canvasEvents = ["pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave"] as const;
export type CanvasPointer = {
  index: number;
  type: typeof canvasEvents[number];
  pointerType: "mouse" | "pen" | "touch";
  x: number;
  y: number;
  buttons: number;
};

export function validSize({ width, height }: CanvasSize) {
  return [width, height].every(n => Number.isInteger(n) && n >= 1 && n <= maxSide);
}

export function withinBudget(list: CanvasDeclaration[]) {
  // Reserve at least one pixel for each layer whose dimensions are not resolved yet.
  return list.length <= maxCanvases &&
    list.reduce((sum, item) => sum + (item.width === undefined ? 1 : item.width * item.height), 0) <= maxPixels;
}

// Fixed buffers keep their exact dimensions. Divide the remaining budget among
// viewport layers and preserve aspect ratio, including on very wide displays.
export function fitCanvasSize(list: CanvasDeclaration[], width: number, height: number, dpr: number): CanvasSize {
  const count = list.filter(c => c.auto).length;
  const fixed = list.reduce((sum, c) => sum + (c.auto ? 0 : c.width * c.height), 0);
  const budget = Math.floor((maxPixels - fixed) / Math.max(1, count));
  width = Math.max(1, width);
  height = Math.max(1, height);
  const scale = Math.min(dpr, maxSide / Math.max(width, height), Math.sqrt(budget / (width * height)));
  return {
    width: Math.max(1, Math.min(budget, Math.floor(width * scale))),
    height: Math.max(1, Math.min(budget, Math.floor(height * scale))),
  };
}

// Shared with the QuickJS facade. Only fixed, numeric-argument methods go here.
export const methods = {
  save: 0, restore: 0, beginPath: 0, closePath: 0, fill: 0, stroke: 0,
  moveTo: 2, lineTo: 2, quadraticCurveTo: 4, bezierCurveTo: 6, arcTo: 5,
  rect: 4, fillRect: 4, strokeRect: 4, clearRect: 4,
  translate: 2, rotate: 1, scale: 2, transform: 6, setTransform: 6, resetTransform: 0,
};
export const extraMethods = ["arc", "ellipse", "fillText", "strokeText", "drawImage"];
export const paintOps = new Set(["fill", "stroke", "fillRect", "strokeRect", "clearRect", "fillText", "strokeText", "drawImage"]);
export const defaults = {
  strokeStyle: "#000000", fillStyle: "#000000", globalAlpha: 1, lineWidth: 1,
  lineCap: "butt", lineJoin: "miter", shadowBlur: 0, shadowColor: "transparent",
  shadowOffsetX: 0, shadowOffsetY: 0, font: "10px sans-serif",
  textAlign: "start", textBaseline: "alphabetic", imageSmoothingEnabled: true,
};
const enums = {
  lineCap: ["butt", "round", "square"], lineJoin: ["round", "bevel", "miter"],
  textAlign: ["left", "right", "center", "start", "end"],
  textBaseline: ["top", "hanging", "middle", "alphabetic", "ideographic", "bottom"],
};

type Gradient = { points: number[]; stops: [number, string][] };
export type DrawCommand = [number, string, ...unknown[]];

function number(value: unknown, min = -32768, max = 32768): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}
function numbers(args: unknown[]) {
  return args.every(value => number(value));
}
function color(value: unknown) {
  return typeof value === "string" && value.length <= 80 &&
    /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]+|(?:rgba?|hsla?)\([0-9.,% /+-]+\))$/i.test(value);
}
export function gradient(value: unknown): value is Gradient {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2 ||
      !("points" in value) || !("stops" in value)) return false;
  const { points, stops } = value;
  return Array.isArray(points) && numbers(points) &&
    (points.length === 4 || (points.length === 6 && points[2] >= 0 && points[5] >= 0)) &&
    Array.isArray(stops) && stops.length <= maxStops && stops.every(stop =>
      Array.isArray(stop) && stop.length === 2 && number(stop[0], 0, 1) && color(stop[1]));
}
const font = /^(?:italic )?(?:(?:bold|[1-9]00) )?([1-9]\d{0,2})px [\w ,"'-]+$/;
function validStyle(key: string, value: unknown) {
  if (Object.hasOwn(enums, key))
    return typeof value === "string" && enums[key as keyof typeof enums].includes(value);
  switch (key) {
    case "fillStyle": case "strokeStyle": return color(value) || gradient(value);
    case "shadowColor": return color(value);
    case "globalAlpha": return number(value, 0, 1);
    case "lineWidth": return number(value, 0.001, 256);
    case "shadowBlur": return number(value, 0, 32);
    case "shadowOffsetX": case "shadowOffsetY": return number(value, -256, 256);
    case "imageSmoothingEnabled": return typeof value === "boolean";
    case "font": return typeof value === "string" && value.length <= 96 && Number(font.exec(value)?.[1]) <= 256;
    default: return false;
  }
}
export function imagePath(path: unknown): path is string {
  return typeof path === "string" && path.length <= 128 && /^assets\/[\w-]+\.(?:png|jpe?g|webp)$/.test(path);
}

function validCommand(op: string, args: unknown[]) {
  if (Object.hasOwn(methods, op))
    return args.length === methods[op as keyof typeof methods] && numbers(args) && (op !== "arcTo" || Number(args[4]) >= 0);
  if (op === "arc" || op === "ellipse") {
    const count = op === "arc" ? 5 : 7;
    return (args.length === count || (args.length === count + 1 && typeof args[count] === "boolean")) &&
      numbers(args.slice(0, count)) && Number(args[2]) >= 0 && (op === "arc" || Number(args[3]) >= 0);
  }
  if (op === "fillText" || op === "strokeText")
    return (args.length === 3 || args.length === 4) && typeof args[0] === "string" &&
      args[0].length <= 256 && numbers(args.slice(1));
  if (op === "drawImage")
    return [3, 5, 9].includes(args.length) && imagePath(args[0]) && numbers(args.slice(1));
  return args.length === 1 && validStyle(op, args[0]);
}

// Bound the whole batch across all layers, including repeated paints of a complex path.
export function validDrawing(value: unknown, count: number): value is DrawCommand[] {
  if (!Array.isArray(value) || !count || value.length > maxCommands) return false;
  let paints = 0;
  for (const command of value) {
    if (!Array.isArray(command) || command.length < 2 || command.length > 11) return false;
    const [index, op, ...args] = command;
    if (!Number.isInteger(index) || index < 0 || index >= count || typeof op !== "string" ||
        !validCommand(op, args)) return false;
    if (paintOps.has(op) && ++paints > 256)
      return false;
  }
  return true;
}
