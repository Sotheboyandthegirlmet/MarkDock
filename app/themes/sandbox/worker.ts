import { createSession, loadEngine } from "./engine.ts";
import { createPainter } from "./painter.ts";
import { isEvent, isRun, type Permission, type Reply } from "./protocol.ts";

function send(reply: Reply) {
  self.postMessage(reply);
}

loadEngine().then((engine) => {
  let session: ReturnType<typeof createSession> | undefined;
  let painter: ReturnType<typeof createPainter> | undefined;
  let grants: Permission[] = [];
  let lastSample = -Infinity;
  // The host waits for the acknowledgement before posting the next event, including during decode.
  self.onmessage = async ({ data }: MessageEvent<unknown>) => {
    let result: Reply;
    try {
      if (!session && isRun(data)) {
        grants = data.config.permissions;
        if (data.config.canvases?.length) {
          let next = 0;
          const surfaces = data.config.canvases.map(({ width, height, layer }) =>
            layer ? data.surfaces![next++] : new OffscreenCanvas(width, height));
          painter = createPainter(surfaces, data.images ?? {}, data.config.canvases);
        }
        session = createSession(engine, data);
        result = session.execute();
      } else if (session && isEvent(data, grants)) {
        if (data.name === "viewport" && data.canvasSize) painter?.resize(data.canvasSize);
        result = session.execute(data);
      } else {
        throw new Error("Invalid message");
      }
      if (result.type === "complete" && performance.now() - lastSample >= 1000) {
        lastSample = performance.now();
        result.memory = session.memory();
      }
      if (result.type === "complete" && result.draw) {
        if (!painter) throw new Error("No canvas");
        if (!("name" in data && data.name === "dispose")) {
          const layers = await painter.paint(result.draw);
          if (layers.length) result.layers = layers;
        }
        delete result.draw;
      }
    } catch {
      result = { type: "failed", reason: "script" };
    }
    if (result.type === "failed" || data && typeof data === "object" && "name" in data && data.name === "dispose") {
      self.onmessage = null;
      painter?.close();
      session?.dispose();
    }
    send(result);
  };
  send({ type: "ready" });
}).catch(() => send({ type: "failed", reason: "unavailable" }));
