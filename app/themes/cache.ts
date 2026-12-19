import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { restoreTheme, type CompiledTheme, type Theme } from "./template.ts";
import { maxPackage, maxZip } from "./assets.ts";
import { themeDB } from "./startup.ts";
import { builtinURL, isBuiltin, type Builtin } from "./builtins.ts";

const compiler = process.env.MARKDOCK_THEME_COMPILER;
const versions: Record<Builtin, string | undefined> = {
  pixel: process.env.MARKDOCK_PIXEL_VERSION,
  "pine-lake": process.env.MARKDOCK_PINE_LAKE_VERSION,
};

type Entry = {
  bytes: Uint8Array;
  source: string;
  builtinVersion?: string;
  pixelVersion?: string; // Legacy cache entries for the first bundled ZIP.
  compiler?: string;
  compiled: CompiledTheme;
  checksum: number;
};

declare global {
  interface Window {
    __markdockRead?: { key: string; entry: Promise<Entry | undefined> };
  }
}

export type LoadedTheme = { theme: Theme; key: string; bytes: Uint8Array; cached: boolean };

// Wait for transaction commit before replacing any existing localStorage reference.
function access<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open(themeDB.name, themeDB.version);
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error("主题存储打开超时"));
    }, 2000);
    open.onupgradeneeded = () => open.result.createObjectStore(themeDB.store);
    open.onerror = () => {
      clearTimeout(timer);
      reject(open.error);
    };
    open.onsuccess = () => {
      clearTimeout(timer);
      const db = open.result;
      try {
        if (expired) return;
        const tx = db.transaction(themeDB.store, mode);
        const request = operation(tx.objectStore(themeDB.store));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

// Fast corruption check, including on LAN origins without SubtleCrypto.
// Template allowlists still run on every restore.
function checksum(value: string | Uint8Array, hash = 2166136261) {
  if (typeof value === "string") {
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  } else {
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value[i], 16777619);
  }
  return hash >>> 0;
}

export const packageId = (bytes: Uint8Array) => bytesToHex(sha256(bytes));

function sourceKey(bytes: Uint8Array, previous?: string) {
  // Previously installed ZIPs use the original length/checksum key. New library
  // entries share the content identity used by the server and theme settings.
  if (previous && /^idb:\d+:\d+$/.test(previous)) return "idb:" + bytes.length + ":" + checksum(bytes);
  return "idb:" + packageId(bytes);
}

function outputChecksum({ apiVersion, name, html, css, pixelChrome, background, startup, tokens, system, sources, assets }: CompiledTheme) {
  const metadata = JSON.stringify([apiVersion, name, pixelChrome, background, startup, tokens, system, sources]);
  let hash = checksum(css, checksum(html, checksum(metadata)));
  for (const [path, data] of Object.entries(assets)) hash = checksum(data, checksum(path, hash));
  return hash;
}

async function write({ theme, bytes, key }: LoadedTheme) {
  const { apiVersion, name, pixelChrome, background, startup, tokens, system, html, css, sources, assets } = theme;
  const compiled = { apiVersion, name, pixelChrome, background, startup, tokens, system, html, css, sources, assets };
  const entry: Entry = {
    bytes,
    source: isBuiltin(key) ? sourceKey(bytes) : key,
    builtinVersion: isBuiltin(key) ? versions[key] : undefined,
    compiler,
    compiled,
    checksum: outputChecksum(compiled),
  };
  await access("readwrite", (store) => store.put(entry, key));
}

async function fetchBuiltin(key: Builtin, signal?: AbortSignal) {
  const response = await fetch(builtinURL(key) + "?v=" + versions[key], { signal });
  if (!response.ok) throw new Error("无法读取内置主题");
  return new Uint8Array(await response.arrayBuffer());
}

export async function loadTheme(input: string | File, signal?: AbortSignal): Promise<LoadedTheme> {
  signal?.throwIfAborted();
  let bytes: Uint8Array | undefined;
  let key: string;
  if (typeof input === "string" && (isBuiltin(input) || input.startsWith("idb:"))) {
    key = input;
  } else {
    if (typeof input !== "string" && input.size > maxPackage) throw new Error("压缩包不能超过 9 MiB");
    bytes = typeof input === "string"
      ? Uint8Array.from(atob(input), (ch) => ch.charCodeAt(0))
      : new Uint8Array(await input.arrayBuffer());
    key = sourceKey(bytes);
  }
  const builtin = isBuiltin(key) ? key : undefined;
  // Consume the head script's read only for the selected package. Validate it like any other entry.
  const early = typeof window !== "undefined" && signal ? window.__markdockRead : undefined;
  const entry: Entry | undefined = await (early?.key === key
    ? early.entry
    : access("readonly", (store) => store.get(key)).catch(() => undefined));
  signal?.throwIfAborted();
  // Strict Mode can abort and immediately restart the effect while the read is in flight.
  if (early && window.__markdockRead === early) delete window.__markdockRead;
  if (
    entry?.bytes instanceof Uint8Array &&
    entry.bytes.length <= maxPackage &&
    entry.source === sourceKey(entry.bytes, entry.source) &&
    (builtin ? (entry.builtinVersion ?? entry.pixelVersion) === versions[builtin] : entry.source === key) &&
    (!bytes || bytes.every((value, i) => entry.bytes[i] === value))
  ) {
    bytes = entry.bytes;
    try {
      if (entry.compiler === compiler && entry.checksum === outputChecksum(entry.compiled)) {
        const script = entry.compiled.apiVersion === 3
          ? (await import("./sandbox/script.ts")).restoreScript(bytes)
          : undefined;
        signal?.throwIfAborted();
        return { theme: restoreTheme(entry.compiled, script), key, bytes, cached: true };
      }
    } catch {
      signal?.throwIfAborted();
      // Invalid cached output can be rebuilt from the original ZIP below.
    }
  }
  const source = bytes ?? (builtin ? fetchBuiltin(builtin, signal) : undefined);
  if (!source) throw new Error("找不到已保存的主题，请重新导入 ZIP");
  const [{ parseTheme }, zip] = await Promise.all([import("./parse.ts"), source]);
  signal?.throwIfAborted();
  const theme = await parseTheme(zip);
  signal?.throwIfAborted();
  const result = { theme, bytes: zip, key, cached: false };
  // The library decides where to store new imports. Never persist a private download here.
  if (builtin || input === key) void write(result).catch(() => {});
  return result;
}

export async function savePackage(result: LoadedTheme) {
  try {
    await write(result);
    return result.key;
  } catch {
    // Private browsing or quota limits can disable IndexedDB.
    if (result.bytes.length > maxZip) throw new Error("大型主题需要 IndexedDB 存储空间");
    const { encode } = await import("./parse.ts");
    return encode(result.bytes);
  }
}

export function discardPackage(key: string | null) {
  if (key?.startsWith("idb:")) void access("readwrite", (store) => store.delete(key)).catch(() => {});
}
