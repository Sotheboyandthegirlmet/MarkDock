import { canvasEvents, defaults, extraMethods, maxCommands, maxDepth, maxStops, methods } from "./canvasProtocol.ts";

// Included in the QuickJS closure. No native canvas, bitmap or host function crosses into the VM.
export const canvasSdk = String.raw`
  const draw = [], frames = new Map(), resizers = [];
  let frameId = 0;
  if (allowed("canvas")) {
    const surfaces = new Map();
    const makeGradient = points => {
      const stops = [];
      return { points, stops, addColorStop(offset, color) {
        if (stops.length >= ${maxStops}) throw new RangeError("Too many gradient stops");
        stops.push([offset, color]);
      }};
    };
    for (const [index, spec] of config.canvases.entries()) {
      const send = (op, ...args) => {
        if (draw.length >= ${maxCommands}) throw new RangeError("Too many drawing commands");
        draw.push([index, op, ...args]);
      };
      const stack = [];
      const initialStyle = () => (${JSON.stringify(defaults)});
      let style = initialStyle();
      if (spec.auto) resizers.push(({ width, height }) => {
        if (width === spec.width && height === spec.height) return;
        spec.width = width;
        spec.height = height;
        stack.length = 0;
        style = initialStyle();
      });
      const ctx = {
        createLinearGradient: (x0, y0, x1, y1) => makeGradient([x0, y0, x1, y1]),
        createRadialGradient: (x0, y0, r0, x1, y1, r1) => makeGradient([x0, y0, r0, x1, y1, r1]),
      };
      for (const key of Object.keys(style)) Object.defineProperty(ctx, key, {
        get: () => style[key],
        set(value) { send(key, value); style[key] = value }
      });
      for (const op of ${JSON.stringify([...Object.keys(methods), ...extraMethods])}) {
        ctx[op] = (...args) => {
          if (op === "save") {
            if (stack.length >= ${maxDepth}) throw new RangeError("Canvas stack full");
            stack.push({ ...style });
          }
          if (op === "restore" && stack.length) style = stack.pop();
          send(op, ...args);
        };
      }
      const canvas = {
        name: spec.name, layer: spec.layer || "inline",
        get width() { return spec.width }, get height() { return spec.height },
        getContext: kind => kind === "2d" ? ctx : null
      };
      if (!spec.layer && allowed("events")) canvas.on = (type, fn) => {
        if (!${JSON.stringify(canvasEvents)}.includes(type)) throw new TypeError("Invalid canvas event");
        return on("canvas:" + index + ":" + type, fn);
      };
      ctx.canvas = Object.freeze(canvas);
      surfaces.set(spec.name, canvas);
    }
    api.canvas = { get: name => surfaces.get(name) };
  }
  if (allowed("ui") || allowed("canvas")) {
    globalThis.requestAnimationFrame = fn => {
      if (typeof fn !== "function" || frames.size >= 32) throw new TypeError("Invalid animation callback");
      frames.set(++frameId, fn);
      return frameId;
    };
    globalThis.cancelAnimationFrame = id => { frames.delete(id) };
    api.animation = {
      requestFrame: requestAnimationFrame, cancelFrame: cancelAnimationFrame,
      tween(duration, update) {
        if (!Number.isFinite(duration) || duration <= 0 || duration > 60000 || typeof update !== "function")
          throw new TypeError("Invalid animation");
        let start, id, stopped = false;
        const step = async now => {
          start ??= now;
          const progress = Math.min(1, (now - start) / duration);
          await update(progress);
          if (!stopped && progress < 1) id = requestAnimationFrame(step);
        };
        id = requestAnimationFrame(step);
        return () => { stopped = true; cancelAnimationFrame(id) };
      }
    };
  }
  async function animate(time) {
    // A callback may cancel a sibling. Newly registered callbacks wait for the next frame.
    for (const id of [...frames.keys()]) {
      const fn = frames.get(id);
      if (frames.delete(id)) await fn(time);
    }
  }
`;
