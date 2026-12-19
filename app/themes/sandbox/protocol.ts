import {
  canvasEvents, imagePath, maxCanvases, validDrawing, validSize, withinBudget,
  type CanvasPointer, type CanvasSize, type CanvasSpec, type DrawCommand,
} from "./canvasProtocol.ts";

export const scriptBytes = 64 * 1024;
export const executionMs = 500;
export const eventMs = 30;
export const maxLogs = 16;
export const logLength = 256;
export const storageBytes = 256 * 1024;
export const maxChanges = 64;
export const maxTimers = 32;
export const maxModules = 16;
export const moduleBytes = 256 * 1024;
export const modulePath = /^scripts\/[\w-]{1,64}\.js$/;
export const memoryLimit = 16 * 1024 * 1024;
export type Settings = Record<string, string | boolean | number>;

export const permissions = ["events", "ui", "storage", "appearance", "bookmarks", "canvas", "media"] as const;
export type Permission = typeof permissions[number];
export type Appearance = { dark: boolean; accent: string; layout: string };
export type Stats = { bookmarks: number; categories: number; starred: number; pinned: number };
export type Viewport = { width: number; height: number; scrollY: number };
export type Config = {
  permissions: Permission[];
  appearance?: Appearance;
  bookmarks?: Stats;
  viewport?: Viewport;
  canvases?: CanvasSpec[];
  storage?: string;
  settings?: Settings;
};

// Transferred only to the trusted Worker. The VM receives the serializable config alone.
export type Run = {
  type: "run"; source: string; modules?: Record<string, string>; config: Config; images?: Record<string, string>; surfaces?: OffscreenCanvas[];
};
export type Layer = { index: number; image: string };
export type ThemeEvent =
  | { name: "suspend" | "resume" | "dispose" }
  | { name: "pointermove"; value: { x: number; y: number; clientX: number; clientY: number } }
  | { name: "viewport"; value: Viewport; canvasSize?: CanvasSize }
  | { name: "settings"; value: Settings }
  | { name: "timer"; value: number }
  | { name: "time"; value: number }
  | { name: "frame"; value: number }
  | { name: "canvas"; value: CanvasPointer }
  | { name: "action"; value: string }
  | { name: "appearance"; value: Appearance }
  | { name: "bookmarks"; value: Stats };

export type Change =
  | { op: "create"; parent: string; id: string; tag: "span" | "strong" | "small" | "button"; value: string }
  | { op: "remove"; id: string }
  | { op: "media"; kind: "audio" | "video"; id: string; command: "play" | "pause" | "seek" | "volume"; value: number }
  | { op: "state"; key: string; value: string | null }
  | { op: "text"; id: string; value: string }
  | { op: "style"; id: string; key: string; value: string | null }
  | { op: "class"; id: string; key: string; value: boolean };

export type Update = {
  type: "complete";
  logs: string[];
  changes: Change[];
  watch: string[];
  timers?: { count: number; due: number };
  memory?: number;
  draw?: DrawCommand[];
  layers?: Layer[];
  storage?: string;
};
export type Result = Update | { type: "failed"; reason: "unavailable" | "timeout" | "script" | "storage" };
export type Reply = { type: "ready" } | Result;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function only(data: Record<string, unknown>, keys: string[]) {
  return Object.keys(data).every((key) => keys.includes(key));
}

export function validName(key: unknown): key is string {
  return typeof key === "string" && /^[a-z][a-z0-9-]{0,47}$/.test(key);
}

export function validSource(value: unknown): value is string {
  return typeof value === "string" && value.length <= scriptBytes && !value.includes("\0") &&
    new TextEncoder().encode(value).length <= scriptBytes;
}

function validSettings(value: unknown): value is Settings {
  return record(value) && Object.keys(value).length <= 24 && Object.entries(value).every(([key, v]) =>
    validName(key) && (typeof v === "boolean" || (typeof v === "number" && Math.abs(v) <= 1e6) ||
      (typeof v === "string" && /^#[a-fA-F0-9]{6}$/.test(v))));
}

export function validModules(modules: unknown): modules is Record<string, string> {
  if (!record(modules) || Object.keys(modules).length > maxModules) return false;
  let bytes = 0;
  return Object.entries(modules).every(([path, source]) => modulePath.test(path) && validSource(source) &&
    (bytes += new TextEncoder().encode(source).length) <= moduleBytes);
}

export function validPermissions(list: unknown): list is Permission[] {
  return Array.isArray(list) && list.length <= permissions.length && new Set(list).size === list.length &&
    list.every((item) => permissions.includes(item));
}

export function validStorage(data: unknown): data is string {
  if (typeof data !== "string" || data.length > storageBytes || new TextEncoder().encode(data).length > storageBytes)
    return false;
  try {
    const values: unknown = JSON.parse(data);
    if (!record(values)) return false;
    const keys = Object.keys(values);
    return keys.length <= 128 && keys.every(validName);
  } catch {
    return false;
  }
}

function validStats(data: unknown) {
  return record(data) && only(data, ["bookmarks", "categories", "starred", "pinned"]) &&
    [data.bookmarks, data.categories, data.starred, data.pinned].every(
    (n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0);
}
function validAppearance(data: unknown) {
  return record(data) && only(data, ["dark", "accent", "layout"]) &&
    typeof data.dark === "boolean" && typeof data.accent === "string" &&
    data.accent.length <= 64 && (data.layout === "list" || data.layout === "grid");
}
function validViewport(data: unknown) {
  return record(data) && only(data, ["width", "height", "scrollY"]) &&
    [data.width, data.height, data.scrollY].every(Number.isFinite);
}

function hasValidSize(data: unknown): data is CanvasSize {
  return record(data) && typeof data.width === "number" && typeof data.height === "number" &&
    validSize({ width: data.width, height: data.height });
}

function validCanvases(data: unknown): data is CanvasSpec[] {
  return Array.isArray(data) && data.length <= maxCanvases &&
    data.every(c => record(c) && only(c, ["name", "width", "height", "layer", "auto"]) && validName(c.name) &&
      (c.layer === undefined || c.layer === "background" || c.layer === "foreground") &&
      (c.auto === undefined || (c.layer !== undefined && c.auto === true)) && hasValidSize(c)) &&
    new Set(data.map(c => c.name)).size === data.length && withinBudget(data);
}

function validSurfaces(data: unknown, specs: CanvasSpec[]) {
  const direct = specs.filter(c => c.layer);
  if (!direct.length) return data === undefined;
  return typeof OffscreenCanvas !== "undefined" && Array.isArray(data) && data.length === direct.length &&
    new Set(data).size === data.length && direct.every(({ width, height }, i) =>
      data[i] instanceof OffscreenCanvas && data[i].width === width && data[i].height === height);
}

function validImages(data: unknown) {
  if (!record(data)) return false;
  let total = 0;
  return Object.entries(data).every(([key, value]) => imagePath(key) && typeof value === "string" &&
    (total += value.length) <= 4 * 1024 * 1024 + 4096);
}

export function isRun(data: unknown): data is Run {
  if (!record(data) || data.type !== "run" || !validSource(data.source) || !record(data.config)) return false;
  const { permissions: list, appearance, bookmarks, viewport, storage, canvases } = data.config;
  return only(data, ["type", "source", "modules", "config", "images", "surfaces"]) &&
    (data.modules === undefined || validModules(data.modules)) &&
    (data.config.settings === undefined || validSettings(data.config.settings)) &&
    only(data.config, ["permissions", "appearance", "bookmarks", "viewport", "storage", "canvases", "settings"]) && validPermissions(list) &&
    (list.includes("canvas") ? validCanvases(canvases) && validSurfaces(data.surfaces, canvases) &&
      (data.images === undefined || validImages(data.images)) :
      canvases === undefined && data.images === undefined && data.surfaces === undefined) &&
    (list.includes("appearance") ? validAppearance(appearance) : appearance === undefined) &&
    (list.includes("bookmarks") ? validStats(bookmarks) : bookmarks === undefined) &&
    (list.includes("events") ? validViewport(viewport) : viewport === undefined) &&
    (list.includes("storage") ? validStorage(storage) : storage === undefined);
}

export function isEvent(data: unknown, grants: Permission[]): data is ThemeEvent {
  if (!record(data)) return false;
  const { name, value } = data;
  if (name === "dispose" || name === "suspend" || name === "resume") return only(data, ["name"]);
  if (name === "viewport") return grants.includes("events") && validViewport(value) &&
    only(data, ["name", "value", "canvasSize"]) && (data.canvasSize === undefined ||
      (grants.includes("canvas") && hasValidSize(data.canvasSize) && only(data.canvasSize, ["width", "height"])));
  if (!only(data, ["name", "value"])) return false;
  if (name === "appearance") return grants.includes("appearance") && validAppearance(value);
  if (name === "bookmarks") return grants.includes("bookmarks") && validStats(value);
  if (name === "settings") return validSettings(value);
  if (name === "frame") return (grants.includes("canvas") || grants.includes("ui")) && typeof value === "number" && Number.isFinite(value) && value >= 0;
  if (!grants.includes("events")) return false;
  if (name === "canvas") return grants.includes("canvas") && record(value) &&
    only(value, ["index", "type", "x", "y", "pointerType", "buttons"]) &&
    typeof value.index === "number" && Number.isInteger(value.index) && value.index >= 0 && value.index < maxCanvases &&
    canvasEvents.some(type => type === value.type) &&
    (value.pointerType === "mouse" || value.pointerType === "pen" || value.pointerType === "touch") &&
    [value.x, value.y].every(Number.isFinite) && Number.isInteger(value.buttons);
  if (name === "time" || name === "timer") return Number.isSafeInteger(value);
  if (name === "action") return validName(value);
  return name === "pointermove" && record(value) && only(value, ["x", "y", "clientX", "clientY"]) &&
    [value.x, value.y, value.clientX, value.clientY].every(Number.isFinite);
}

function isChange(data: unknown, grants: Permission[]): data is Change {
  if (!record(data)) return false;
  const { op, key, value, id } = data;
  if (op === "state") return only(data, ["op", "key", "value"]) && validName(key) &&
    (value === null || (typeof value === "string" && value.length <= 256));
  if (op === "media") return grants.includes("media") && only(data, ["op", "kind", "id", "command", "value"]) &&
    validName(id) && (data.kind === "audio" || data.kind === "video") && typeof value === "number" && value >= 0 &&
    ((data.command === "play" && grants.includes("events") && value === 0) || (data.command === "pause" && value === 0) ||
      (data.command === "seek" && value <= 86400) || (data.command === "volume" && value <= 1));
  if (!grants.includes("ui")) return false;
  if (op === "remove") return only(data, ["op", "id"]) && validName(id);
  if (op === "create") return only(data, ["op", "id", "parent", "tag", "value"]) &&
    validName(id) && validName(data.parent) && typeof value === "string" && value.length <= 2048 &&
    (data.tag === "span" || data.tag === "strong" || data.tag === "small" || (data.tag === "button" &&
      grants.includes("events") && !!value.trim()));
  if (op === "text") return only(data, ["op", "id", "value"]) && validName(id) &&
    typeof value === "string" && value.length <= 2048;
  if (!only(data, ["op", "id", "key", "value"])) return false;
  if (op === "style") return (id === "" || validName(id)) && typeof key === "string" &&
    /^--theme-[a-z][a-z0-9-]{0,47}$/.test(key) &&
    (value === null || (typeof value === "string" && /^[#\w.%+ /-]{1,128}$/.test(value) && !value.includes("/*")));
  return op === "class" && validName(id) && validName(key) && !/^(ls|md)-/.test(key) && typeof value === "boolean";
}

function validLayers(data: unknown, specs: CanvasSpec[]) {
  if (!Array.isArray(data) || !data.length || data.length > specs.length) return false;
  const seen = new Set<number>();
  for (const item of data) {
    if (!record(item) || !only(item, ["index", "image"])) return false;
    const { index, image } = item;
    if (typeof index !== "number" || !Number.isInteger(index) || seen.has(index) || !specs[index] || specs[index].layer ||
        typeof image !== "string" || !image.startsWith("data:image/png;base64,iVBORw0KGgo") ||
        image.length > specs[index].width * specs[index].height * 7 + 65536) return false;
    seen.add(index);
  }
  return true;
}

// Check both in the Worker and at the receiving end. Never trust the guest's copy of the grants.
type CanvasChannel = { commands?: CanvasSpec[] } | { layers?: CanvasSpec[] };
export function isReply(data: unknown, grants: Permission[] = [], channel: CanvasChannel = {}): data is Reply {
  if (!record(data)) return false;
  if (data.type === "ready") return only(data, ["type"]);
  if (data.type === "failed") return only(data, ["type", "reason"]) && (data.reason === "unavailable" ||
    data.reason === "timeout" || data.reason === "script" || data.reason === "storage");
  return data.type === "complete" && only(data, ["type", "logs", "changes", "watch", "storage", "draw", "layers", "timers", "memory"]) &&
    (data.memory === undefined || ("layers" in channel && typeof data.memory === "number" &&
      Number.isSafeInteger(data.memory) && data.memory >= 0 && data.memory <= memoryLimit * 2)) &&
    (data.timers === undefined || (grants.includes("events") && record(data.timers) && only(data.timers, ["count", "due"]) &&
      typeof data.timers.count === "number" && Number.isInteger(data.timers.count) && data.timers.count > 0 &&
      data.timers.count <= maxTimers && Number.isSafeInteger(data.timers.due))) &&
    (data.layers === undefined || (grants.includes("canvas") && "layers" in channel && validLayers(data.layers, channel.layers ?? []))) &&
    (data.draw === undefined || (grants.includes("canvas") && "commands" in channel && validDrawing(data.draw, channel.commands?.length ?? 0))) &&
    Array.isArray(data.logs) && data.logs.length <= maxLogs &&
    data.logs.every((line) => typeof line === "string" && line.length <= logLength) &&
    Array.isArray(data.changes) && data.changes.length <= maxChanges && data.changes.every((c) => isChange(c, grants)) &&
    Array.isArray(data.watch) && data.watch.length <= 4 && new Set(data.watch).size === data.watch.length &&
    data.watch.every((key) => key === "frame" ? grants.includes("canvas") || grants.includes("ui") :
      grants.includes("events") && (key === "time" || key === "pointermove" ||
        (key === "canvas" && grants.includes("canvas")))) &&
    (data.storage === undefined || (grants.includes("storage") && validStorage(data.storage)));
}
