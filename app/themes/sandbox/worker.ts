import { evaluate, loadEngine } from "./engine.ts";
import { isRun, type Reply } from "./protocol.ts";

function send(reply: Reply) {
  self.postMessage(reply);
}

// Exactly one initialization per dedicated Worker. Only the VM receives theme source.
loadEngine().then((engine) => {
  self.onmessage = ({ data }: MessageEvent<unknown>) => {
    self.onmessage = null;
    send(isRun(data) ? evaluate(engine, data.source) : { type: "failed", reason: "script" });
  };
  send({ type: "ready" });
}).catch(() => send({ type: "failed", reason: "unavailable" }));
