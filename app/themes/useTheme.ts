"use client";
import { useEffect, useMemo, useState } from "react";
import { createDiagnostics } from "./sandbox/diagnostics";
import { settingValues } from "./sandbox/settings";
import type { Settings } from "./sandbox/protocol";
import { loadTheme, packageId, savePackage, type LoadedTheme } from "./cache";
import { isBuiltin, type Builtin } from "./builtins";
import { addLocal, addPrivate, itemKey, localSource, readItem, readPrivate, selectLocal,
  type LibraryItem, type Selection } from "./library";
import { activeKey, backgroundKey, clearPrivateStartup, finishThemeStartup, privateKey,
  saveStartup, startupKey, startupTimeout, storageKey } from "./startup";

const scriptsKey = "markdock.themeScripts";

function useThemeSettings(theme: LoadedTheme["theme"] | null, preview: boolean) {
  const source = useMemo(() => {
    if (!theme?.settings.length || !theme.storageId) return;
    const key = "markdock.settings." + theme.storageId;
    let saved: string | null = null;
    try { saved = localStorage.getItem(key); } catch { /* Defaults still work. */ }
    return { key, fields: theme.settings, initial: settingValues(theme.settings, saved) };
  }, [theme]);
  const [edit, setEdit] = useState<{ source: NonNullable<typeof source>; values: Settings; reset: boolean }>();
  const [issue, setIssue] = useState("");
  useEffect(() => {
    setIssue("");
    if (!source || preview || edit?.source !== source) return;
    try {
      if (edit.reset) localStorage.removeItem(source.key);
      else localStorage.setItem(source.key, JSON.stringify(edit.values));
    } catch {
      setIssue("无法保存主题设置，本次调整仅在当前页面生效");
    }
  }, [source, preview, edit]);
  const values = source && (edit?.source === source ? edit.values : source.initial);
  function change(...args: [] | [key: string, value: Settings[string]]) {
    if (!source) return;
    setEdit(previous => {
      const current = previous?.source === source ? previous.values : source.initial;
      if (!args.length) return { source, values: settingValues(source.fields), reset: true };
      const [key, value] = args;
      return { source, values: { ...current, [key]: value }, reset: false };
    });
  }
  return { values, change, issue };
}

function useScriptPreference(theme: LoadedTheme["theme"] | null) {
  const [enabled, setEnabled] = useState(true);
  const session = useMemo(() => Symbol(), [theme]);
  const [paused, setPaused] = useState<symbol | null>(null);
  const [revision, setRevision] = useState(0);
  const running = enabled && paused !== session;
  const diagnostics = useMemo(createDiagnostics, [theme, revision, running]);
  function restart() {
    setPaused(null);
    setRevision(value => value + 1);
  }
  const [saveError, setSaveError] = useState("");
  const [issue, setIssue] = useState("");
  const [warning, setWarning] = useState("");
  useEffect(() => {
    try { setEnabled(localStorage.getItem(scriptsKey) !== "off"); } catch { setEnabled(false); }
  }, []);
  useEffect(() => {
    setWarning(issue);
    if (!issue) return;
    const timer = setTimeout(() => setWarning(""), 5000);
    return () => clearTimeout(timer);
  }, [issue]);
  function toggle(value: boolean) {
    setPaused(null);
    setEnabled(value);
    try {
      localStorage.setItem(scriptsKey, value ? "on" : "off");
      setSaveError("");
    } catch {
      setSaveError("浏览器无法保存脚本开关，本次切换仅在当前页面生效");
    }
  }
  return { enabled, running, toggle, issue, warning, saveError, report: setIssue,
    restart, stop: () => setPaused(session), diagnostics };
}

function resetSelection() {
  localStorage.removeItem(activeKey);
  localStorage.removeItem("linkspace.activeTheme");
  localStorage.removeItem(backgroundKey);
  localStorage.removeItem(startupKey);
}

// Move existing browser preferences only after the new key is safely written.
export function readPreference(key: string) {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const legacy = key.replace(/^markdock/, "linkspace");
  const value = localStorage.getItem(legacy);
  if (value !== null) {
    try {
      localStorage.setItem(key, value);
      localStorage.removeItem(legacy);
    } catch {
      // Keep the original when browser storage is full.
    }
  }
  return value;
}

async function migratePackage(source: string, result: LoadedTheme, signal: AbortSignal) {
  if (source.startsWith("idb:") || source.startsWith("local:")) return;
  try {
    const id = await savePackage(result);
    // Keep the old Base64 ZIP until the transaction commits and respect changes in other tabs.
    if (!signal.aborted && id === result.key && readPreference(storageKey) === source) {
      localStorage.setItem(storageKey, id);
      localStorage.removeItem("linkspace.zip");
      if (readPreference(activeKey) === "custom") saveStartup(id, result.theme.startup, result.theme.assets);
    }
  } catch {
    // The original package is still available for the next visit.
  }
}

export function useTheme(admin: boolean) {
  const [active, setActive] = useState<(Pick<LoadedTheme, "theme" | "key"> & { selection: string }) | null>(null);
  const [preview, setPreview] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const current = preview ?? active;
  const currentKey = preview ? (preview.item ? itemKey(preview.item) : preview.key) : active?.selection;
  const isPrivate = currentKey?.startsWith("private:");
  const theme = isPrivate && !admin ? null : current?.theme ?? null;
  const script = useScriptPreference(theme);
  const settings = useThemeSettings(theme, !!preview);
  useEffect(() => {
    setPreview(null);
    setActive(null);
    setIssue("");
    if (!admin) clearPrivateStartup();
    const controller = new AbortController();
    const { signal } = controller;
    function timeout() {
      controller.abort();
      setActive(null);
      setBusy(false);
      setIssue("恢复主题超时，已使用 Linear");
    }
    async function load() {
      try {
        if (new URLSearchParams(location.search).has("safe")) {
          resetSelection();
          localStorage.removeItem(privateKey);
          clearPrivateStartup();
          finishThemeStartup();
          return;
        }
        // Hydration itself may have taken longer than the startup deadline.
        if (document.documentElement.dataset.themeLoading === "timeout") return timeout();
        const id = admin && localStorage.getItem(privateKey);
        const key = readPreference(activeKey);
        if (!id && !isBuiltin(key) && key !== "custom") return finishThemeStartup();
        window.addEventListener(startupTimeout, timeout, { signal });
        setBusy(true);
        if (id) {
          const result = await readPrivate(id, signal);
          if (!signal.aborted) setActive({ key: result.key, theme: result.theme, selection: "private:" + id });
          return;
        }
        const source = isBuiltin(key) ? key : readPreference(storageKey);
        if (!source) throw new Error("未保存主题");
        const result = await loadTheme(localSource(source), signal);
        if (signal.aborted) return;
        setActive({ key: source.startsWith("local:") ? source : result.key, theme: result.theme,
          selection: isBuiltin(key) ? key : "local:" + packageId(result.bytes) });
        if (key === "custom") {
          // Populate a missing record for themes installed before the startup extension.
          if (result.theme.startup && source.startsWith("idb:") && !(startupKey in localStorage) &&
              readPreference(storageKey) === source && readPreference(activeKey) === "custom") {
            saveStartup(source, result.theme.startup, result.theme.assets);
          }
          void migratePackage(source, result, signal);
        }
      } catch {
        if (!signal.aborted) {
          clearPrivateStartup();
          finishThemeStartup();
          setIssue("无法恢复主题，已使用 Linear");
        }
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [admin]);

  async function inspect(input: Builtin | LibraryItem | File, close: () => void) {
    if (busy) return;
    setBusy(true);
    setIssue("");
    try {
      let result: Selection;
      if (typeof input === "string") result = await loadTheme(input);
      else if (input instanceof File) {
        result = await loadTheme(input);
        // Import adds a reusable template. Applying it only changes this browser's selection.
        result.item = admin ? await addPrivate(input) : await addLocal(result);
      } else result = await readItem(input);
      setPreview(result);
      close();
    } catch (error) {
      setIssue(error instanceof Error ? "无法导入 · " + error.message : "主题文件无效");
    } finally {
      setBusy(false);
    }
  }
  async function apply(linear = false) {
    if (busy) return;
    let key = preview?.key;
    setBusy(true);
    setIssue("");
    try {
      if (linear) {
        resetSelection();
      } else if (preview?.item && !preview.item.source) {
        if (!admin) throw new Error("请重新登录");
        localStorage.setItem(privateKey, preview.item.id);
      } else if (preview) {
        if (preview.item) {
          key = selectLocal(preview.item);
          saveStartup(key, preview.theme.startup, preview.theme.assets);
        } else {
          localStorage.setItem(activeKey, preview.key);
          localStorage.removeItem(startupKey);
        }
        localStorage.removeItem(backgroundKey);
        const background = preview.theme.background ?? preview.theme.tokens?.background;
        if (preview.item && background) {
          try { localStorage.setItem(backgroundKey, background); } catch { /* Optional. */ }
        }
      }
      if (admin && (linear || !isPrivate)) {
        localStorage.removeItem(privateKey);
        clearPrivateStartup();
      }
    } catch {
      setIssue("浏览器无法保存主题选择，请检查可用空间或存储设置");
      return;
    } finally {
      setBusy(false);
    }
    setActive(linear || !preview ? null : { key: key!, theme: preview.theme, selection: currentKey! });
    setPreview(null);
  }
  return {
    theme,
    startupKey: preview ? undefined : isPrivate ? active?.selection : active?.key,
    currentKey,
    preview: !!preview,
    inspect,
    apply,
    cancel: () => {
      setPreview(null);
      setIssue("");
    },
    busy,
    script,
    settings,
    issue: issue || settings.issue || script.saveError || (theme?.script ? script.issue : ""),
    scriptWarning: preview || !theme?.script ? "" : script.warning,
  };
}
