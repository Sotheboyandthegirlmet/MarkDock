"use client";
import { useEffect, useState } from "react";
import { discardPackage, loadTheme, pixelURL, savePackage, type LoadedTheme } from "./cache";
import { activeKey, backgroundKey, finishThemeStartup, saveStartup, startupKey, startupTimeout, storageKey } from "./startup";
import { maxZip } from "./assets";
import { runScript } from "./sandbox/runtime";

const scriptErrors = {
  unavailable: "浏览器无法启动主题沙盒",
  timeout: "主题脚本运行超时",
  script: "主题脚本异常或超出资源限制",
};

function useThemeScript(theme: LoadedTheme["theme"] | null) {
  const [issue, setIssue] = useState("");
  const [warning, setWarning] = useState("");
  useEffect(() => {
    setIssue("");
    setWarning("");
    if (theme?.apiVersion !== 3 || !theme.script) return;
    let timer: ReturnType<typeof setTimeout>;
    const stop = runScript(theme.script, (result) => {
      if (result.type === "complete") {
        for (const line of result.logs) console.info("[MarkDock theme.js]", line);
        return;
      }
      const message = scriptErrors[result.reason] + "，已保留静态主题";
      setIssue(message);
      setWarning(message);
      timer = setTimeout(() => setWarning(""), 5000);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [theme]);
  return { issue, warning };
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
  if (source.startsWith("idb:")) return;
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

async function selectCustom(preview: LoadedTheme) {
  const next = await savePackage(preview);
  const previous = readPreference(storageKey);
  try {
    localStorage.setItem(storageKey, next);
    localStorage.setItem(activeKey, "custom");
  } catch (error) {
    if (previous !== next) {
      if (previous) localStorage.setItem(storageKey, previous);
      else localStorage.removeItem(storageKey);
      discardPackage(next);
    }
    throw error;
  }
  localStorage.removeItem("linkspace.zip");
  saveStartup(next, preview.theme.startup, preview.theme.assets);
  if (previous !== next) discardPackage(previous);
}

export function useTheme() {
  const [active, setActive] = useState<Pick<LoadedTheme, "theme" | "key"> | null>(null);
  const [preview, setPreview] = useState<LoadedTheme | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const theme = preview?.theme ?? active?.theme ?? null;
  const script = useThemeScript(theme);
  useEffect(() => {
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
        if (storageKey in localStorage || "linkspace.zip" in localStorage) setSaved("已导入主题");
        if (new URLSearchParams(location.search).has("safe")) {
          resetSelection();
          finishThemeStartup();
          return;
        }
        // Hydration itself may have taken longer than the startup deadline.
        if (document.documentElement.dataset.themeLoading === "timeout") return timeout();
        const key = readPreference(activeKey);
        if (key !== "pixel" && key !== "custom") return finishThemeStartup();
        window.addEventListener(startupTimeout, timeout, { signal });
        setBusy(true);
        const source = key === "pixel" ? "pixel" : readPreference(storageKey);
        if (!source) throw new Error("未保存主题");
        const result = await loadTheme(source, signal);
        if (signal.aborted) return;
        setActive({ key: result.key, theme: result.theme });
        if (key === "custom") {
          setSaved(result.theme.name);
          // Populate a missing record for themes installed before the startup extension.
          if (result.theme.startup && source.startsWith("idb:") && !(startupKey in localStorage) &&
              readPreference(storageKey) === source && readPreference(activeKey) === "custom") {
            saveStartup(source, result.theme.startup, result.theme.assets);
          }
          void migratePackage(source, result, signal);
        }
      } catch {
        if (!signal.aborted) {
          finishThemeStartup();
          setIssue("无法恢复主题，已使用 Linear");
        }
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  async function inspect(input: "pixel" | "saved" | File, close: () => void) {
    setBusy(true);
    setIssue("");
    try {
      const source = input === "saved" ? readPreference(storageKey) : input;
      if (!source) throw new Error("未保存主题");
      const result = await loadTheme(source);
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
    setBusy(true);
    setIssue("");
    try {
      if (linear) {
        resetSelection();
      } else if (preview) {
        if (preview.key === "pixel") {
          localStorage.setItem(activeKey, "pixel");
          localStorage.removeItem(startupKey);
        } else {
          await selectCustom(preview);
          setSaved(preview.theme.name);
        }
        localStorage.removeItem(backgroundKey);
        if (preview.key !== "pixel" && preview.theme.background) {
          try {
            localStorage.setItem(backgroundKey, preview.theme.background);
          } catch {
            // A full store should not prevent using an already saved theme.
          }
        }
      }
    } catch {
      setIssue(!linear && preview && preview.bytes.length > maxZip
        ? "超过 1 MiB 的主题需要 IndexedDB，请检查浏览器存储权限和可用空间"
        : "浏览器无法保存主题，请检查可用空间或存储设置");
      if (!linear) return;
    } finally {
      setBusy(false);
    }
    setActive(linear || !preview ? null : { key: preview.key, theme: preview.theme });
    setPreview(null);
  }
  return {
    theme,
    startupKey: preview ? undefined : active?.key,
    preview: !!preview,
    inspect,
    apply,
    cancel: () => {
      setPreview(null);
      setIssue("");
    },
    busy,
    issue: issue || script.issue,
    scriptWarning: preview ? "" : script.warning,
    saved,
    pixel: pixelURL,
  };
}
