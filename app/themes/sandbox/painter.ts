import { canvasImages } from "./canvasImages.ts";
import {
  defaults, extraMethods, gradient, maxCommands, maxDepth, methods, paintOps, withinBudget,
  type CanvasSize, type CanvasSpec, type DrawCommand,
} from "./canvasProtocol.ts";
import type { Layer } from "./protocol.ts";

// Worker-only API. The application TypeScript project targets lib.dom.
declare const FileReaderSync: new () => { readAsDataURL(blob: Blob): string };

function layer(surface: OffscreenCanvas, direct: boolean) {
  // Only inline layers require pixel readback. Let the browser accelerate direct layers.
  const ctx = surface.getContext("2d", { willReadFrequently: !direct });
  if (!ctx) throw new Error("Canvas 2D unavailable");
  return { ctx, direct, depth: 0, segments: 0, areaScale: 1, pixels: surface.width * surface.height };
}

export function createPainter(surfaces: OffscreenCanvas[], images: Record<string, string>, specs: CanvasSpec[]) {
  const layers = surfaces.map((surface, index) => layer(surface, !!specs[index].layer));
  const bitmaps = canvasImages(images);

  function resize(size: CanvasSize) {
    if (!withinBudget(specs.map(c => c.auto ? { ...c, ...size } : c))) throw new Error("Canvas budget exceeded");
    surfaces.forEach((surface, index) => {
      if (!specs[index].auto || (surface.width === size.width && surface.height === size.height)) return;
      // Shrink first so rotating a tall buffer cannot temporarily allocate a square one.
      if (size.height < surface.height) surface.height = size.height;
      if (size.width !== surface.width) surface.width = size.width;
      if (size.height !== surface.height) surface.height = size.height;
      layers[index] = layer(surface, true);
    });
  }

  // Only validated QuickJS batches reach this Worker-local renderer. State, paths and
  // pixels persist across events, so their limits must persist across batches too.
  async function paint(commands: DrawCommand[]) {
    for (const [, op, path] of commands) {
      if (op === "drawImage") await bitmaps.load(path as string);
    }
    const dirty = new Set<number>();
    let pathWork = 0;
    let pixels = 0;
    for (const [index, op, ...args] of commands) {
      const target = layers[index];
      const { ctx } = target;
      if (Object.hasOwn(defaults, op)) {
        const value = args[0];
        if ((op === "fillStyle" || op === "strokeStyle") && gradient(value)) {
          const [a, b, c, d, e, f] = value.points;
          const fill = value.points.length === 4 ? ctx.createLinearGradient(a, b, c, d) :
            ctx.createRadialGradient(a, b, c, d, e, f);
          for (const [offset, color] of value.stops) fill.addColorStop(offset, color);
          ctx[op] = fill;
        } else Reflect.set(ctx, op, value);
        continue;
      }
      if (!target.direct && paintOps.has(op)) dirty.add(index);
      if (op === "save" && ++target.depth > maxDepth) throw new Error("Canvas stack full");
      if (op === "restore" && target.depth) target.depth--;
      if (op === "beginPath") target.segments = 0;
      if (/^(?:moveTo|lineTo|quadraticCurveTo|bezierCurveTo|arcTo|arc|ellipse|rect|closePath)$/.test(op) &&
          ++target.segments > maxCommands) throw new Error("Path too long");
      if (op === "stroke" || op === "fill") {
        pathWork += target.segments;
        if (pathWork > 4 * maxCommands) throw new Error("Path budget exceeded");
      }
      if (op === "drawImage") args[0] = bitmaps.get(args[0] as string);
      if (op === "drawImage" || op.endsWith("Rect")) {
        const image = op === "drawImage" && args.length === 3 ? args[0] as ImageBitmap : undefined;
        const area = image ? image.width * image.height : Math.abs(Number(args.at(-1)) * Number(args.at(-2)));
        pixels += Math.min(area * target.areaScale, target.pixels);
        if (pixels > 32 * 1024 * 1024) throw new Error("Paint budget exceeded");
      }
      if (!Object.hasOwn(methods, op) && !extraMethods.includes(op))
        throw new Error("Invalid drawing command");
      Reflect.apply(ctx[op as keyof typeof methods], ctx, args);
      if (["scale", "translate", "rotate", "transform", "setTransform", "resetTransform", "restore"].includes(op)) {
        const { a, b, c, d, e, f } = ctx.getTransform();
        if (!(Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d)) <= 128 &&
              Math.abs(e) <= 65536 && Math.abs(f) <= 65536)) throw new Error("Transform out of range");
        target.areaScale = Math.abs(a * d - b * c);
      }
    }
    // Native layers present directly. Only changed inline images cross the message channel.
    return Promise.all([...dirty].map(async (index): Promise<Layer> => ({
      index, image: new FileReaderSync().readAsDataURL(await surfaces[index].convertToBlob({ type: "image/png" })),
    })));
  }
  return { paint, resize, close: bitmaps.close };
}
