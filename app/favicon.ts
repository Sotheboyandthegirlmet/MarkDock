// Only fetch from the origin explicitly saved by the administrator.
export async function favicon(url: URL) {
  const signal = AbortSignal.timeout(3000);
  async function read(target: URL, html = false) {
    const response = await fetch(target, { signal, redirect: "error", cache: "no-store" });
    const mime = response.headers.get("content-type")?.split(";")[0].toLowerCase();
    if (
      !response.ok ||
      !response.body ||
      !mime ||
      !(html
        ? mime === "text/html"
        : /^image\/(png|jpeg|gif|webp|x-icon|vnd\.microsoft\.icon|svg\+xml)$/.test(mime))
    ) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) {
        await reader.cancel();
        if (!html) return null;
        break;
      }
      chunks.push(Buffer.from(value));
    }
    if (!chunks.length) return null;
    const data = Buffer.concat(chunks);
    return html ? data.toString() : "data:" + mime + ";base64," + data.toString("base64");
  }
  const root = new URL("/", url);
  const icon = await read(new URL("/favicon.ico", root)).catch(() => null);
  if (icon) return icon;
  try {
    const html = await read(root, true);
    const link = html?.match(/<link\b[^>]*\brel=["'][^"']*\bicon\b[^"']*["'][^>]*>/i)?.[0];
    const href = link?.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href) {
      const target = new URL(href, root);
      if (target.origin === root.origin && !target.username && !target.password) return await read(target);
    }
  } catch {
    /* Missing icons use the bookmark initial. */
  }
  return null;
}
