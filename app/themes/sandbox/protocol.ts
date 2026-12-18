export const scriptBytes = 64 * 1024;
export const executionMs = 500;
export const maxLogs = 16;
export const logLength = 256;

export type Run = { type: "run"; source: string };
export type Result =
  | { type: "complete"; logs: string[] }
  | { type: "failed"; reason: "unavailable" | "timeout" | "script" };
export type Reply = { type: "ready" } | Result;

export function validSource(value: unknown): value is string {
  return typeof value === "string" && value.length <= scriptBytes && !value.includes("\0") &&
    new TextEncoder().encode(value).length <= scriptBytes;
}

export function isRun(value: unknown): value is Run {
  return !!value && typeof value === "object" && "type" in value && value.type === "run" &&
    "source" in value && validSource(value.source);
}

export function isReply(value: unknown): value is Reply {
  if (!value || typeof value !== "object" || !("type" in value)) return false;
  if (value.type === "ready") return true;
  if (value.type === "failed") return "reason" in value &&
    (value.reason === "unavailable" || value.reason === "timeout" || value.reason === "script");
  return value.type === "complete" && "logs" in value && Array.isArray(value.logs) &&
    value.logs.length <= maxLogs && value.logs.every((line) => typeof line === "string" && line.length <= logLength);
}
