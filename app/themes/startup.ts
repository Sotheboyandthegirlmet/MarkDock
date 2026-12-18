export const activeKey = "markdock.activeTheme";
export const backgroundKey = "markdock.themeBackground";
export const storageKey = "markdock.zip";
export const themeDB = { name: "markdock.themes", version: 1, store: "packages" };
const backgroundColor = /^#[\da-f]{6}$/i;
export const startupTimeout = "markdock:theme-timeout";
const outlineKey = "markdock.startupLayout";
const maxBoxes = 48;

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
    const active = read("${activeKey}");
    if (active !== "pixel" && active !== "custom") return;
    const pixel = active === "pixel";
    const color = pixel ? "#1b1d43" : localStorage.getItem("${backgroundKey}");
    if (${backgroundColor}.test(color)) root.style.setProperty("--theme-background", color);
    else if (dark) root.style.setProperty("--theme-background", "#151619");
    root.dataset.themeLoading = "pending";
    root.dataset.themeCover = active;
    if (pixel) {
      const h = new Date().getHours();
      root.dataset.scene = h < 6 || h >= 22 ? "night" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
      if (dark) root.dataset.sceneDark = "";
    }
    setTimeout(() => {
      if (root.dataset.themeLoading !== "pending") return;
      root.dataset.themeLoading = "timeout";
      delete root.dataset.themeCover;
      delete root.dataset.scene;
      delete root.dataset.sceneDark;
      root.style.removeProperty("--theme-background");
      root.style.removeProperty("--theme-panels");
      delete window.__markdockRead;
      window.dispatchEvent(new Event("${startupTimeout}"));
    }, 10000);

    const key = pixel ? "pixel" : localStorage.getItem("${storageKey}");
    if (!pixel && !/^idb:[0-9]{1,8}:[0-9]{1,10}$/.test(key)) return;
    try {
      const cached = JSON.parse(sessionStorage.getItem("${outlineKey}"));
      if (cached?.key === key && cached.dark === dark && cached.width === innerWidth && cached.height === innerHeight) {
        const { boxes, background } = cached;
        if (!pixel && typeof background === "string" && ${backgroundColor}.test(background)) {
          root.style.setProperty("--theme-background", background);
        }
        const layers = [];
        for (const box of boxes.slice(0, ${maxBoxes})) {
          if (!Array.isArray(box) || box.length !== 5 || !box.every(n => Number.isInteger(n) && Math.abs(n) <= 16384)) continue;
          const [x,y,w,h,kind] = box;
          const fill = kind === 1 ? "var(--startup-card)" : "var(--startup-panel)";
          layers.push("linear-gradient(" + fill + " 0 0) " + x + "px " + y + "px/" + w + "px " + h + "px no-repeat");
        }
        if (layers.length) root.style.setProperty("--theme-panels", layers.join(","));
      }
    } catch {}

    if (!window.indexedDB) return;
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
  let background;
  if (key !== "pixel") {
    for (const element of [page, page.ownerDocument.body]) {
      const color = element.ownerDocument.defaultView?.getComputedStyle(element).backgroundColor ?? "";
      const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
      if (rgb) {
        background = "#" + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, "0")).join("");
        break;
      }
    }
  }
  try {
    host.sessionStorage.setItem(outlineKey, JSON.stringify({
      key, dark: page.dataset.dark === "true", width: innerWidth, height: innerHeight, boxes, background,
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
    delete root.dataset.sceneDark;
    root.style.removeProperty("--theme-background");
    root.style.removeProperty("--theme-panels");
    if (win) delete win.__markdockRead;
  }
  // On a busy device the portal's first paint can take longer than the fade itself.
  if (reveal && win?.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) {
    win.requestAnimationFrame(() => win.setTimeout(clear, 200));
  } else clear();
}
