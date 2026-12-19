import { unzipSync } from "fflate";
import { componentNames, componentPath, isThemeVersion } from "./template.ts";
import { modulePath } from "./sandbox/protocol.ts";
import { readScript } from "./sandbox/script.ts";
import { assetType, maxMedia, maxPackage, maxZip, requireValid } from "./assets.ts";
import { layoutNames, layoutPath } from "./layouts.ts";

// The server only stores ZIP bytes. Rendering, SVG checks and compilation stay in the browser.
export function readArchive(bytes: Uint8Array) {
  requireValid(bytes.length <= maxPackage, "压缩包不能超过 9 MiB（普通文件 1 MiB，音视频额外 8 MiB）");
  const seen = new Set<string>();
  let total = 0;
  let mediaSize = 0;
  let mediaCompressed = 0;
  const files = unzipSync(bytes, {
    filter({ name, originalSize, size }) {
      requireValid(!seen.has(name) && seen.size < 72, "文件重名或超过 72 个文件");
      seen.add(name);
      const mime = assetType(name);
      if (mime && /^(video|audio)\//.test(mime)) {
        mediaSize += Math.max(originalSize, size);
        mediaCompressed += size;
        requireValid(mediaSize <= maxMedia, "音视频合计不能超过 8 MiB");
      } else {
        total += Math.max(originalSize, size);
        requireValid(total <= 3 * maxZip, "普通文件解压后不能超过 3 MiB");
      }
      if (["assets/", "components/", "dialogs/", "states/", "scripts/"].includes(name)) return false;
      requireValid(
        mime || modulePath.test(name) || /^(theme\.json|theme\.js|index\.html|style\.css|preview\.webp)$/.test(name) ||
          componentNames.some((key) => name === componentPath(key)) ||
          layoutNames.some((key) => name === layoutPath(key)),
        "不支持的文件：" + name.slice(0, 80),
      );
      if ((!mime && name !== "preview.webp") || mime === "image/svg+xml")
        requireValid(originalSize <= 64 * 1024 && size <= 64 * 1024, "单个文本文件不能超过 64 KiB");
      return true;
    },
  });
  requireValid(bytes.length - mediaCompressed <= maxZip, "除音视频外，压缩包不能超过 1 MiB");
  function read(name: string) {
    requireValid(files[name], "缺少 " + name);
    return new TextDecoder("utf-8", { fatal: true }).decode(files[name]);
  }
  const meta = JSON.parse(read("theme.json"));
  requireValid(
    isThemeVersion(meta?.apiVersion) &&
      typeof meta.name === "string" && meta.name.trim() && meta.name.length <= 40,
    "请检查主题名和 apiVersion",
  );
  const script = readScript(meta, files, bytes);
  requireValid(files["index.html"], "缺少 index.html");
  requireValid(files["style.css"], "缺少 style.css");
  return { files, read, meta, script };
}
