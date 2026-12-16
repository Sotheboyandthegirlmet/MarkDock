export const activeKey = "markdock.activeTheme";
export const backgroundKey = "markdock.themeBackground";
const backgroundColor = /^#[\da-f]{6}$/i;
export const startupTimeout = "markdock:theme-timeout";

// Runs in <head> before the server-rendered Linear UI can paint. Never read the ZIP here.
export const startupScript = `(() => {
  try {
    if (location.pathname !== "/" || new URLSearchParams(location.search).has("safe")) return;
    const read = key => localStorage.getItem(key) ?? localStorage.getItem(key.replace("markdock", "linkspace"));
    const active = read("${activeKey}");
    if (active !== "pixel" && active !== "custom") return;
    const root = document.documentElement;
    const color = active === "pixel" ? "#1b1d43" : localStorage.getItem("${backgroundKey}");
    if (${backgroundColor}.test(color)) {
      root.style.setProperty("--theme-background", color);
    } else {
      try {
        if (JSON.parse(read("markdock"))?.dark) root.style.setProperty("--theme-background", "#151619");
      } catch {}
    }
    root.dataset.themeLoading = "pending";
    setTimeout(() => {
      if (root.dataset.themeLoading !== "pending") return;
      root.dataset.themeLoading = "timeout";
      window.dispatchEvent(new Event("${startupTimeout}"));
    }, 10000);
  } catch {}
})();`;

export function finishThemeStartup(root = document.documentElement) {
  delete root.dataset.themeLoading;
  root.style.removeProperty("--theme-background");
}
