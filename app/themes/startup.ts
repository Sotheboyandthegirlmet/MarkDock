import { builtins } from "./builtins.ts";
import { maxDuration, maxStartupBytes, sizes, startupColor, startupImage, startupImages, type Startup } from "./startupConfig.ts";
import type { Assets } from "./assets.ts";
import type { Theme } from "./template.ts";

export const activeKey = "markdock.activeTheme";
export const privateKey = "markdock.privateTheme";
const privateColorKey = "markdock.privateBackground";
export const backgroundKey = "markdock.themeBackground";
export const storageKey = "markdock.zip";
export const themeDB = { name: "markdock.themes", version: 1, store: "packages" };
export const startupKey = "markdock.themeStartup";
const properties = ["--theme-background", "--theme-panels", "--startup-card", "--startup-panel",
  "--startup-image", "--startup-size", "--startup-position", "--startup-gradient", "--startup-filter",
  "--startup-rendering", "--startup-duration"];
const maxRecord = Math.ceil(maxStartupBytes * 4 / 3) + 16 * 1024;
export const startupTimeout = "markdock:theme-timeout";
const outlineKey = "markdock.startupLayout";
const maxBoxes = 48;

// One bounded record for the applied package. Failure to reserve space must not undo Apply.
export function saveStartup(key: string, config: Startup | undefined, assets: Assets, store = localStorage) {
  try {
    if (!config || !/^(idb|private|local):/.test(key)) return store.removeItem(startupKey);
    const images = startupImages(config, assets);
    const data = JSON.stringify({ key, config, images });
    if (data.length <= maxRecord) {
      try {
        store.setItem(startupKey, data);
        return;
      } catch { /* Keep colors and motion if only the images exceed the available quota. */ }
    }
    store.setItem(startupKey, JSON.stringify({ key, config }));
  } catch {
    // Package keys prevent a previous theme's record from being reused.
  }
}

// A private poster lives only in the current tab. Never replace the visitor's local poster or cache the ZIP.
export function clearPrivateStartup(host = window) {
  try { host.sessionStorage.removeItem(startupKey); } catch { /* Session storage is optional. */ }
  try { host.localStorage.removeItem(privateColorKey); } catch { /* Local storage is optional. */ }
}

export function savePrivateStartup(key: string, theme: Theme, page: HTMLElement, host = window) {
  const background = theme.background ?? pageBackground(page) ?? theme.tokens?.background;
  // A new tab has no poster. Keep only the selected package ID and a literal fill across tabs.
  try {
    if (background && host.localStorage.getItem(privateKey) === key.slice("private:".length))
      host.localStorage.setItem(privateColorKey, key + background);
  } catch { /* The in-tab poster may still be available. */ }
  try {
    const config = background ? { background, ...theme.startup } : theme.startup;
    saveStartup(key, config, theme.assets, host.sessionStorage);
  } catch { /* Disabled session storage must not prevent private themes from loading. */ }
}

// Runs in <head> before Linear can paint. Leave ZIP decoding and cache validation to loadTheme.
export const startupScript = `(() => {
  try {
    if (location.pathname !== "/") return;
    const read = key => localStorage.getItem(key) ?? localStorage.getItem(key.replace("markdock", "linkspace"));
    const root = document.documentElement;
    let dark = false;
    try { dark = JSON.parse(read("markdock"))?.dark === true; } catch {}
    if (dark) root.dataset.startDark = "";
    if (new URLSearchParams(location.search).has("safe")) return;
    const id = document.currentScript?.dataset.admin === "true" && localStorage.getItem("${privateKey}");
    const privateSelection = /^[a-f0-9]{64}$/.test(id);
    const active = privateSelection ? "private" : read("${activeKey}");
    const bundled = ${JSON.stringify(builtins).replaceAll("<", "\\u003c")};
    const builtin = Object.hasOwn(bundled, active);
    if (!builtin && active !== "custom" && !privateSelection) return;
    const key = privateSelection ? "private:" + id : builtin ? active : localStorage.getItem("${storageKey}");
    const validKey = privateSelection || builtin || /^(idb:([0-9]{1,8}:[0-9]{1,10}|[a-f0-9]{64})|local:[a-f0-9]{64})$/.test(key);
    const set = (name, value) => root.style.setProperty(name, value);
    const hex = value => typeof value === "string" && ${startupColor}.test(value);
    const percent = value => Number.isInteger(value) && value >= 0 && value <= 100;
    const fill = privateSelection && localStorage.getItem("${privateColorKey}");
    const color = fill && fill.startsWith(key) ? fill.slice(key.length) :
      active === "custom" && localStorage.getItem("${backgroundKey}");
    if (hex(color)) set("--theme-background", color);
    else if (dark) set("--theme-background", "#151619");
    root.dataset.themeLoading = "pending";
    root.dataset.themeCover = active;
    setTimeout(() => {
      if (root.dataset.themeLoading !== "pending") return;
      root.dataset.themeLoading = "timeout";
      delete root.dataset.themeCover;
      delete root.dataset.scene;
      for (const name of ${JSON.stringify(properties)}) root.style.removeProperty(name);
      delete window.__markdockRead;
      window.dispatchEvent(new Event("${startupTimeout}"));
    }, 10000);

    if (!validKey) return;
    try {
      const cached = JSON.parse(sessionStorage.getItem("${outlineKey}"));
      if (cached?.key === key && cached.dark === dark) {
        const { boxes, background } = cached;
        if (hex(background)) set("--theme-background", background);
        const layers = [];
        const sameSize = cached.width === innerWidth && cached.height === innerHeight;
        for (const box of sameSize ? boxes.slice(0, ${maxBoxes}) : []) {
          if (!Array.isArray(box) || box.length !== 5 || !box.every(n => Number.isInteger(n) && Math.abs(n) <= 16384)) continue;
          const [x,y,w,h,kind] = box;
          const fill = kind === 1 ? "var(--startup-card)" : "var(--startup-panel)";
          layers.push("linear-gradient(" + fill + " 0 0) " + x + "px " + y + "px/" + w + "px " + h + "px no-repeat");
        }
        if (layers.length) root.style.setProperty("--theme-panels", layers.join(","));
      }
    } catch {}

    // Treat storage as untrusted. Only literal values and bounded raster data reach host CSS.
    try {
      let config, images;
      if (builtin) {
        config = bundled[active].startup;
        images = JSON.parse(document.currentScript?.dataset.images || "{}");
      } else {
        const raw = (privateSelection ? sessionStorage : localStorage).getItem("${startupKey}");
        const record = raw && raw.length <= ${maxRecord} && JSON.parse(raw);
        if (record?.key === key) ({ config, images } = record);
      }
      if (config) {
        const h = new Date().getHours();
        const period = h < 6 || h >= 22 ? "night" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
        root.dataset.scene = period;
        const scene = {};
        const mode = dark && config.dark;
        const narrow = innerWidth * 4 <= innerHeight * 5 && config.narrow;
        for (const part of [config, config.periods?.[period], mode, mode?.periods?.[period], narrow]) {
          if (!part) continue;
          for (const name of ["image", "backgroundSize", "backgroundPosition", "brightness", "saturation", "pixelated"]) {
            if (Object.hasOwn(part, name)) scene[name] = part[name];
          }
          if (hex(part.background)) set("--theme-background", part.background);
          for (const name of ["panel", "card"]) {
            const fill = part.skeleton?.[name];
            if (hex(fill)) set("--startup-" + name, fill);
          }
          const g = part.gradient;
          if (Array.isArray(g) && g.length >= 2 && g.length <= 4 && g.every(hex))
            set("--startup-gradient", "linear-gradient(" + g.join(",") + ")");
        }
        const image = typeof scene.image === "string" && images?.[scene.image];
        if (typeof image === "string" && (builtin || ${startupImage}.test(image)))
          set("--startup-image", 'url("' + image + '")');
        const sizes = ${JSON.stringify(sizes)};
        if (typeof scene.backgroundSize === "string" && Object.hasOwn(sizes, scene.backgroundSize))
          set("--startup-size", sizes[scene.backgroundSize]);
        const pos = scene.backgroundPosition;
        if (Array.isArray(pos) && pos.length === 2 && pos.every(percent))
          set("--startup-position", pos[0] + "% " + pos[1] + "%");
        if (scene.pixelated === true) set("--startup-rendering", "pixelated");
        const { brightness = 100, saturation = 100 } = scene;
        if (percent(brightness) && percent(saturation) && (brightness !== 100 || saturation !== 100))
          set("--startup-filter", "brightness(" + brightness + "%) saturate(" + saturation + "%)");
        const duration = config.transition?.duration;
        if (Number.isInteger(duration) && duration >= 0 && duration <= ${maxDuration})
          set("--startup-duration", duration + "ms");
      }
    } catch {}

    if (privateSelection || key.startsWith("local:") || !window.indexedDB) return;
    const { name, version, store } = ${JSON.stringify(themeDB)};
    window.__markdockRead = { key, entry: new Promise(resolve => {
      const open = indexedDB.open(name, version);
      const timer = setTimeout(() => resolve(undefined), 2000);
      const finish = value => { clearTimeout(timer); resolve(value); };
      open.onupgradeneeded = () => open.result.createObjectStore(store);
      open.onerror = () => finish();
      open.onsuccess = () => {
        const db = open.result;
        try {
          const request = db.transaction(store).objectStore(store).get(key);
          request.onsuccess = () => finish(request.result);
          request.onerror = () => finish();
        } catch { finish(); }
        finally { db.close(); }
      };
    }).catch(() => undefined) };
  } catch {}
})();`;

function pageBackground(page: HTMLElement) {
  for (const element of [page, page.ownerDocument.body, page.ownerDocument.documentElement]) {
    const color = element.ownerDocument.defaultView?.getComputedStyle(element).backgroundColor ?? "";
    const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
    if (rgb) return "#" + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, "0")).join("");
  }
}

// Only retain geometry and a solid fill in this tab. No markup, text, URLs or screenshots.
export function saveThemeLayout(page: HTMLElement, key: string, host = window) {
  const { innerWidth, innerHeight } = host;
  const boxes: number[][] = [];
  // CSS paints the first layer above all later layers. Keep the dock and cards above their groups.
  for (const [selector, kind] of [[".ls-dock", 0], [".ls-open", 1], ['input[type="search"], .ls-group', 0]] as const) {
    for (const node of page.querySelectorAll(selector)) {
      if (boxes.length === maxBoxes) break;
      const { x, y, width, height } = node.getBoundingClientRect();
      if (width && height && y < innerHeight && y + height > 0) {
        boxes.push([x, y, width, height, kind].map(Math.round));
      }
    }
  }
  try {
    host.sessionStorage.setItem(outlineKey, JSON.stringify({
      key, dark: page.dataset.dark === "true", width: innerWidth, height: innerHeight, boxes, background: pageBackground(page),
    }));
  } catch {
    // A disabled/full session store should only cost the outlines on the next reload.
  }
}

export function finishThemeStartup(root = document.documentElement, reveal = false) {
  if (reveal && root.dataset.themeLoading !== "pending") return;
  delete root.dataset.themeLoading;
  const win = root.ownerDocument.defaultView;
  function clear() {
    delete root.dataset.themeCover;
    delete root.dataset.scene;
    for (const name of properties) root.style.removeProperty(name);
    if (win) delete win.__markdockRead;
  }
  // On a busy device the portal's first paint can take longer than the fade itself.
  const duration = parseInt(root.style.getPropertyValue("--startup-duration") || "100", 10);
  if (reveal && duration > 0 && win?.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) {
    win.requestAnimationFrame(() => win.setTimeout(clear, duration + 100));
  } else clear();
}
