import { discardPackage, loadTheme, packageId, savePackage, type LoadedTheme } from "./cache.ts";
import { activeKey, privateKey, storageKey } from "./startup.ts";
import { isBuiltin } from "./builtins.ts";


const localPrefix = "markdock.library.";
export type LibraryItem = {
  id: string; name: string; version: number; size: number; created: number;
  // Only local entries have a source. Private packages are always fetched as an administrator.
  source?: string;
};
export type Selection = LoadedTheme & { item?: LibraryItem };


const validId = /^[a-f0-9]{64}$/;
export const itemKey = (item: LibraryItem) => (item.source ? "local:" : "private:") + item.id;
const localRef = (item: LibraryItem) => item.source?.startsWith("idb:") ? item.source : "local:" + item.id;

export function localSource(key: string) {
  if (!key.startsWith("local:")) return key;
  const entry = localStorage.getItem(localPrefix + key.slice(6));
  if (!entry) throw new Error("找不到本机主题，请重新导入");
  return JSON.parse(entry).source as string;
}

export async function addLocal(result: LoadedTheme): Promise<LibraryItem> {
  const { theme, bytes } = result;
  const id = result.key.startsWith("idb:") && result.key.length === 68 ? result.key.slice(4) : packageId(bytes);
  const source = await savePackage(result);
  const item = { id, source, name: theme.name.trim(), version: theme.apiVersion, size: bytes.length, created: Date.now() };
  localStorage.setItem(localPrefix + id, JSON.stringify(item));
  return item;
}

export async function listLocal(previous: string | null) {
  const items: LibraryItem[] = [];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(localPrefix)) continue;
    try {
      const item = JSON.parse(localStorage.getItem(key)!);
      if (item && key === localPrefix + item.id && validId.test(item.id) &&
          typeof item.name === "string" && typeof item.source === "string" && !isBuiltin(item.source) &&
          Number.isSafeInteger(item.size) && [1, 2, 3].includes(item.version)) items.push(item);
    } catch { /* A damaged record must not hide the rest of the library. */ }
  }
  // The old single selection may be inactive (e.g. the user switched to Linear).
  if (previous && !isBuiltin(previous) && !items.some(item => localRef(item) === previous || item.source === previous)) {
    try {
      const old = await loadTheme(localSource(previous));
      const id = packageId(old.bytes);
      if (!items.some(item => item.id === id)) items.push(await addLocal(old));
    } catch { /* Other local entries remain available even if the old selection is gone. */ }
  }
  return items.sort((a, b) => b.created - a.created);
}

export function selectLocal(item: LibraryItem) {
  const previous = localStorage.getItem(storageKey);
  const key = localRef(item);
  localStorage.setItem(storageKey, key);
  try {
    localStorage.setItem(activeKey, "custom");
  } catch (error) {
    if (previous) localStorage.setItem(storageKey, previous);
    else localStorage.removeItem(storageKey);
    throw error;
  }
  localStorage.removeItem("linkspace.zip");
  return key;
}

export function removeLocal(item: LibraryItem) {
  const last = localStorage.getItem(storageKey);
  if (last === localRef(item) || last === item.source) {
    if (localStorage.getItem(activeKey) === "custom") throw new Error("请先切换本机正在使用的主题");
    localStorage.removeItem(storageKey);
    localStorage.removeItem("linkspace.zip");
  }
  localStorage.removeItem(localPrefix + item.id);
  if (item.source) discardPackage(item.source);
}

async function request(id?: string, options?: RequestInit) {
  if (id !== undefined && !validId.test(id)) throw new Error("主题编号无效");
  const res = await fetch("/api/themes" + (id ? "?id=" + id : ""), {
    ...options, headers: { "X-Navigation": "1", ...options?.headers }, cache: "no-store",
  });
  if (!res.ok) {
    if (id && res.status === 404 && localStorage.getItem(privateKey) === id) localStorage.removeItem(privateKey);
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || (res.status === 413 ? "主题过大，请检查反向代理的上传限制" : "无法访问私有主题库"));
  }
  return res;
}

export async function listPrivate(signal: AbortSignal): Promise<LibraryItem[]> {
  return (await request(undefined, { signal })).json();
}

export async function addPrivate(file: File): Promise<LibraryItem> {
  const res = await request(undefined, { method: "POST", body: file, headers: { "Content-Type": "application/zip" } });
  return res.json();
}

export async function removePrivate(id: string) {
  await request(id, { method: "DELETE" });
}

export async function readPrivate(id: string, signal?: AbortSignal) {
  const res = await request(id, { signal });
  const bytes = await res.arrayBuffer();
  if (packageId(new Uint8Array(bytes)) !== id) throw new Error("主题校验失败，请重试");
  return loadTheme(new File([bytes], "theme.zip"), signal);
}

export async function readItem(item: LibraryItem): Promise<Selection> {
  if (!item.source) return { ...await readPrivate(item.id), item };
  const result = await loadTheme(item.source);
  if (packageId(result.bytes) !== item.id) throw new Error("本机主题缓存已损坏，请重新导入");
  return { ...result, item };
}

export function packageFile(result: LoadedTheme) {
  return new File([result.bytes as Uint8Array<ArrayBuffer>], result.theme.name + ".zip", { type: "application/zip" });
}
