import { createSession, loadEngine } from "./engine.ts";
import { isEvent, isRun, type Permission, type Reply } from "./protocol.ts";

function send(reply: Reply) {
  self.postMessage(reply);
}

loadEngine().then((engine) => {
  let session: ReturnType<typeof createSession> | undefined;
  let grants: Permission[] = [];
  self.onmessage = ({ data }: MessageEvent<unknown>) => {
    let result: Reply;
    if (!session && isRun(data)) {
      grants = data.config.permissions;
      session = createSession(engine, data);
      result = session.execute();
    } else if (session && isEvent(data, grants)) {
      result = session.execute(data);
    } else {
      result = { type: "failed", reason: "script" };
    }
    if (result.type === "failed" || data && typeof data === "object" && "name" in data && data.name === "dispose") {
      self.onmessage = null;
      session?.dispose();
    }
    send(result);
  };
  send({ type: "ready" });
}).catch(() => send({ type: "failed", reason: "unavailable" }));
