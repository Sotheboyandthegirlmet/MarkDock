"use client";
import { useEffect, useState } from "react";
import type { Theme } from "./parse";
import { activeKey, backgroundKey, finishThemeStartup, startupTimeout } from "./startup";

const storageKey = "markdock.zip";
const pixel = "/themes/pixel.zip";

function resetSelection() {
  localStorage.removeItem(activeKey);
  localStorage.removeItem("linkspace.activeTheme");
  localStorage.removeItem(backgroundKey);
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

async function read(source: string, signal?: AbortSignal) {
  const { parseTheme } = await import("./parse");
  signal?.throwIfAborted();
  let bytes: Uint8Array;
  if (source === pixel) {
    const response = await fetch(pixel, { signal });
    if (!response.ok) throw new Error("无法读取内置主题");
    bytes = new Uint8Array(await response.arrayBuffer());
  } else bytes = Uint8Array.from(atob(source), (ch) => ch.charCodeAt(0));
  const theme = await parseTheme(bytes);
  return { theme, source };
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme | null>(null);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof read>> | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    function timeout() {
      controller.abort();
      setTheme(null);
      setBusy(false);
      setIssue("恢复主题超时，已使用 Linear");
    }
    async function load() {
      try {
        const data = readPreference(storageKey);
        if (data) setSaved("已导入主题");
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
        const result = await read(key === "pixel" ? pixel : data || "", signal);
        if (!signal.aborted) {
          setTheme(result.theme);
          if (key !== "pixel") setSaved(result.theme.name);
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
      const { encode, maxZip } = await import("./parse");
      if (typeof input !== "string" && input.size > maxZip) throw new Error("压缩包不能超过 1 MiB");
      const source =
        input === "pixel"
          ? pixel
          : input === "saved"
            ? readPreference(storageKey) || ""
            : encode(new Uint8Array(await input.arrayBuffer()));
      const result = await read(source);
      setPreview(result);
      close();
    } catch (error) {
      setIssue(error instanceof Error ? "无法导入 · " + error.message : "主题文件无效");
    } finally {
      setBusy(false);
    }
  }
  function apply(linear = false) {
    setIssue("");
    try {
      if (linear) {
        resetSelection();
      } else if (preview) {
        if (preview.source !== pixel) {
          localStorage.setItem(storageKey, preview.source);
          setSaved(preview.theme.name);
        }
        localStorage.setItem(activeKey, preview.source === pixel ? "pixel" : "custom");
        localStorage.removeItem(backgroundKey);
        if (preview.source !== pixel && preview.theme.background) {
          try {
            localStorage.setItem(backgroundKey, preview.theme.background);
          } catch {
            // A full store should not prevent using an already saved theme.
          }
        }
      }
    } catch {
      setIssue("浏览器无法保存主题，请检查可用空间或存储设置");
      if (!linear) return;
    }
    setTheme(linear ? null : (preview?.theme ?? null));
    setPreview(null);
  }
  return {
    theme: preview?.theme ?? theme,
    preview: !!preview,
    inspect,
    apply,
    cancel: () => {
      setPreview(null);
      setIssue("");
    },
    busy,
    issue,
    saved,
    pixel,
  };
}
