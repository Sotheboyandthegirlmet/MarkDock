export const scriptBytes = 64 * 1024;
export const executionMs = 500;
export const eventMs = 30;
export const maxLogs = 16;
export const logLength = 256;
export const storageBytes = 256 * 1024;
export const maxChanges = 64;

export const permissions = ["events", "ui", "storage", "appearance", "bookmarks"] as const;
export type Permission = typeof permissions[number];
export type Appearance = { dark: boolean; accent: string; layout: string };
export type Stats = { bookmarks: number; categories: number; starred: number; pinned: number };
export type Viewport = { width: number; height: number; scrollY: number };
export type Config = {
  permissions: Permission[];
  appearance?: Appearance;
  bookmarks?: Stats;
  viewport?: Viewport;
  storage?: string;
};

export type Run = { type: "run"; source: string; config: Config };
export type ThemeEvent =
  | { name: "suspend" | "resume" | "dispose" }
  | { name: "pointermove"; value: { x: number; y: number; clientX: number; clientY: number } }
  | { name: "viewport"; value: Viewport }
  | { name: "time"; value: number }
  | { name: "action"; value: string }
  | { name: "appearance"; value: Appearance }
  | { name: "bookmarks"; value: Stats };

export type Change =
  | { op: "state"; key: string; value: string | null }
  | { op: "text"; id: string; value: string }
  | { op: "style"; id: string; key: string; value: string | null }
  | { op: "class"; id: string; key: string; value: boolean };

export type Update = {
  type: "complete";
  logs: string[];
  changes: Change[];
  watch: string[];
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

export function isRun(data: unknown): data is Run {
  if (!record(data) || data.type !== "run" || !validSource(data.source) || !record(data.config)) return false;
  const { permissions: list, appearance, bookmarks, viewport, storage } = data.config;
  return only(data, ["type", "source", "config"]) &&
    only(data.config, ["permissions", "appearance", "bookmarks", "viewport", "storage"]) && validPermissions(list) &&
    (list.includes("appearance") ? validAppearance(appearance) : appearance === undefined) &&
    (list.includes("bookmarks") ? validStats(bookmarks) : bookmarks === undefined) &&
    (list.includes("events") ? validViewport(viewport) : viewport === undefined) &&
    (list.includes("storage") ? validStorage(storage) : storage === undefined);
}

export function isEvent(data: unknown, grants: Permission[]): data is ThemeEvent {
  if (!record(data)) return false;
  const { name, value } = data;
  if (name === "dispose" || name === "suspend" || name === "resume") return only(data, ["name"]);
  if (!only(data, ["name", "value"])) return false;
  if (name === "appearance") return grants.includes("appearance") && validAppearance(value);
  if (name === "bookmarks") return grants.includes("bookmarks") && validStats(value);
  if (!grants.includes("events")) return false;
  if (name === "time") return Number.isSafeInteger(value);
  if (name === "action") return validName(value);
  if (name === "viewport") return validViewport(value);
  return name === "pointermove" && record(value) && only(value, ["x", "y", "clientX", "clientY"]) &&
    [value.x, value.y, value.clientX, value.clientY].every(Number.isFinite);
}

function isChange(data: unknown, grants: Permission[]): data is Change {
  if (!record(data)) return false;
  const { op, key, value, id } = data;
  if (op === "state") return only(data, ["op", "key", "value"]) && validName(key) &&
    (value === null || (typeof value === "string" && value.length <= 256));
  if (!grants.includes("ui")) return false;
  if (op === "text") return only(data, ["op", "id", "value"]) && validName(id) &&
    typeof value === "string" && value.length <= 2048;
  if (!only(data, ["op", "id", "key", "value"])) return false;
  if (op === "style") return (id === "" || validName(id)) && typeof key === "string" &&
    /^--theme-[a-z][a-z0-9-]{0,47}$/.test(key) &&
    (value === null || (typeof value === "string" && /^[#\w.%+ /-]{1,128}$/.test(value) && !value.includes("/*")));
  return op === "class" && validName(id) && validName(key) && !/^(ls|md)-/.test(key) && typeof value === "boolean";
}

// Check both in the Worker and at the receiving end. Never trust the guest's copy of the grants.
export function isReply(data: unknown, grants: Permission[] = []): data is Reply {
  if (!record(data)) return false;
  if (data.type === "ready") return only(data, ["type"]);
  if (data.type === "failed") return only(data, ["type", "reason"]) && (data.reason === "unavailable" ||
    data.reason === "timeout" || data.reason === "script" || data.reason === "storage");
  return data.type === "complete" && only(data, ["type", "logs", "changes", "watch", "storage"]) &&
    Array.isArray(data.logs) && data.logs.length <= maxLogs &&
    data.logs.every((line) => typeof line === "string" && line.length <= logLength) &&
    Array.isArray(data.changes) && data.changes.length <= maxChanges && data.changes.every((c) => isChange(c, grants)) &&
    Array.isArray(data.watch) && data.watch.length <= 2 &&
    data.watch.every((key) => grants.includes("events") && (key === "time" || key === "pointermove")) &&
    (data.storage === undefined || (grants.includes("storage") && validStorage(data.storage)));
}
