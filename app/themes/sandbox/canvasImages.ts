import { assetType } from "../assets.ts";
import { imagePath, maxPixels, maxSide } from "./canvasProtocol.ts";

// Reject oversized rasters before asking the browser to allocate a decoded bitmap.
// Only inspect the dimension headers. The browser decoder verifies the complete image.
function dimensions(data: DataView, mime: string): [number, number] {
  const byte = (offset: number) => data.getUint8(offset);
  const word = (offset: number) => data.getUint16(offset);
  const tag = (offset: number) => data.getUint32(offset);
  if (mime === "image/png" && tag(0) === 0x89504e47 && tag(4) === 0x0d0a1a0a &&
      tag(8) === 13 && tag(12) === 0x49484452) {
    return [tag(16), tag(20)];
  }
  if (mime === "image/jpeg" && word(0) === 0xffd8) {
    let i = 2;
    while (i < data.byteLength && byte(i++) === 0xff) {
      while (byte(i) === 0xff) i++;
      const marker = byte(i++);
      if (marker === 0xda || marker === 0xd9 || word(i) < 2) break;
      if (marker >= 0xc0 && marker <= 0xc2) return [word(i + 5), word(i + 3)];
      i += word(i);
    }
  }
  if (mime === "image/webp" && tag(0) === 0x52494646 && tag(8) === 0x57454250) {
    // Skip metadata in extended WebP and check the actual VP8/VP8L frame as well.
    let size: [number, number] | undefined;
    for (let i = 12; i + 8 <= data.byteLength;) {
      const length = data.getUint32(i + 4, true);
      let frame: [number, number] | undefined;
      if (tag(i) === 0x56503858) {
        if (byte(i + 8) & 2) break; // animation
        const u24 = (p: number) => data.getUint16(p, true) + byte(p + 2) * 65536;
        size = [u24(i + 12) + 1, u24(i + 15) + 1];
      } else if (tag(i) === 0x5650384c && byte(i + 8) === 0x2f) {
        const bits = data.getUint32(i + 9, true);
        frame = [(bits & 16383) + 1, ((bits >>> 14) & 16383) + 1];
      } else if (tag(i) === 0x56503820) {
        frame = [data.getUint16(i + 14, true) & 16383, data.getUint16(i + 16, true) & 16383];
      }
      if (frame) {
        if (size && (size[0] !== frame[0] || size[1] !== frame[1])) break;
        return frame;
      }
      i += 8 + length + (length % 2);
    }
  }
  throw new Error("Invalid image header");
}

export function canvasImages(assets: Record<string, string>) {
  const images = new Map<string, ImageBitmap>();
  let pixels = 0;
  async function load(path: string) {
    if (images.has(path)) return;
    const mime = assetType(path);
    const prefix = "data:" + mime + ";base64,";
    const source = assets[path];
    if (!imagePath(path) || !mime || !source?.startsWith(prefix) || images.size >= 16)
      throw new Error("Invalid canvas image");
    const bytes = Uint8Array.from(atob(source.slice(prefix.length)), ch => ch.charCodeAt(0));
    const [width, height] = dimensions(new DataView(bytes.buffer), mime);
    if (!width || !height || width > maxSide || height > maxSide || pixels + width * height > maxPixels)
      throw new Error("Image budget exceeded");
    const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }));
    if (bitmap.width * bitmap.height !== width * height) {
      bitmap.close();
      throw new Error("Image dimensions changed");
    }
    pixels += width * height;
    images.set(path, bitmap);
  }
  return {
    load,
    get: (path: string) => images.get(path)!,
    close() {
      for (const image of images.values()) image.close();
      images.clear();
    },
  };
}
