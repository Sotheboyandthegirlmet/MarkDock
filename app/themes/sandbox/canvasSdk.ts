import { canvasEvents, defaults, extraMethods, maxCommands, maxDepth, maxStops, methods } from "./canvasProtocol.ts";

// Included in the QuickJS closure. No native canvas, bitmap or host function crosses into the VM.
export const canvasSdk = String.raw`
  const draw = [], frames = new Map();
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
      let style = ${JSON.stringify(defaults)};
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
      const canvas = { ...spec, getContext: kind => kind === "2d" ? ctx : null };
      if (allowed("events")) canvas.on = (type, fn) => {
        if (!${JSON.stringify(canvasEvents)}.includes(type)) throw new TypeError("Invalid canvas event");
        return on("canvas:" + index + ":" + type, fn);
      };
      ctx.canvas = Object.freeze(canvas);
      surfaces.set(spec.name, canvas);
    }
    api.canvas = { get: name => surfaces.get(name) };
    globalThis.requestAnimationFrame = fn => {
      if (typeof fn !== "function" || frames.size >= 32) throw new TypeError("Invalid animation callback");
      frames.set(++frameId, fn);
      return frameId;
    };
    globalThis.cancelAnimationFrame = id => { frames.delete(id) };
  }
  async function animate(time) {
    // A callback may cancel a sibling. Newly registered callbacks wait for the next frame.
    for (const id of [...frames.keys()]) {
      const fn = frames.get(id);
      if (frames.delete(id)) await fn(time);
    }
  }
`;
