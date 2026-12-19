import { canvasSdk } from "./canvasSdk.ts";
import { logLength, maxChanges, maxLogs, maxTimers } from "./protocol.ts";

// This source runs entirely inside QuickJS. Only dispatch and flush handles leave its closure.
// The host validates serialized output even if a script modifies the guest's built-ins.
export const sdk = String.raw`
(input => {
  const parse = JSON.parse, stringify = JSON.stringify;
  const config = parse(input);
  const allowed = key => config.permissions.includes(key);
  const listeners = new Map(), state = new Map();
  const changes = [], logs = [];
  let logCount = 0, dirty = false;
  const values = Object.assign(Object.create(null), parse(config.storage || "{}"));

  function check(key) {
    if (typeof key !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(key)) throw new TypeError("Invalid key");
    return key;
  }
  function change(item) {
    if (changes.length >= ${maxChanges}) throw new RangeError("Too many updates");
    changes.push(item);
  }
  function off(name, fn) {
    const set = listeners.get(name);
    if (set && set.delete(fn) && !set.size) listeners.delete(name);
  }
  function on(name, fn) {
    if (typeof name !== "string" || name.length > 96 || typeof fn !== "function") throw new TypeError("Invalid listener");
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(fn);
    return () => off(name, fn);
  }
  function once(name, fn) {
    const remove = on(name, value => { remove(); return fn(value) });
    return remove;
  }
  async function notify(name, value) {
    for (const fn of [...(listeners.get(name) || [])]) await fn(value);
  }
  function emit(name, value) {
    if (["ready","suspend","resume","dispose","time","viewport","pointermove","bookmarks","appearance","frame","canvas","timer","settings"].includes(name))
      throw new Error("Reserved event");
    return notify(check(name), value);
  }

  const api = {
    on, off, once, events: { on, off, once, emit },
    state: {
      get: key => state.get(check(key)),
      set(key, value) {
        check(key);
        if (value !== null && typeof value !== "string" && typeof value !== "boolean" && !Number.isFinite(value))
          throw new TypeError("Expected a scalar");
        if (state.get(key) === value) return;
        change({ op: "state", key, value: value === null ? null : String(value) });
        if (value === null) state.delete(key);
        else state.set(key, value);
        for (const fn of [...(listeners.get("state:" + key) || [])]) fn(value);
      },
      subscribe: (key, fn) => on("state:" + check(key), fn),
    }
  };
  ${canvasSdk}
  if (allowed("ui")) {
    const setText = (id, value) => change({ op: "text", id: check(id), value: String(value) });
    const setStyle = (id, key, value) => change({
      op: "style", id: id === "" ? "" : check(id), key, value: value === null ? null : String(value)
    });
    const setClass = (id, key, value) => change({ op: "class", id: check(id), key: check(key), value });
    api.ui = {
      create(parent, id, tag, text) {
        change({ op: "create", parent: check(parent), id: check(id), tag, value: String(text) });
      },
      remove: id => change({ op: "remove", id: check(id) }),
      setText, setStyle, addClass: (id, key) => setClass(id, key, true),
      removeClass: (id, key) => setClass(id, key, false),
      toggle: (id, key, enabled) => setClass(id, key, !!enabled),
    };
    api.text = { set: setText };
    api.style = { set: (key, value) => setStyle("", key, value) };
  }
  if (allowed("storage")) api.storage = {
    get(key) { const value = values[check(key)]; return value === undefined ? undefined : parse(stringify(value)) },
    set(key, value) { values[check(key)] = parse(stringify(value)); dirty = true },
    remove(key) { delete values[check(key)]; dirty = true },
    clear() { for (const key of Object.keys(values)) delete values[key]; dirty = true }
  };
  if (config.settings) {
    const settings = Object.assign(Object.create(null), config.settings);
    api.settings = {
      get: key => settings[check(key)],
      onChange: (key, fn) => on("settings:" + check(key), fn)
    };
    config.settings = settings;
  }
  if (allowed("media")) {
    for (const kind of ["audio", "video"]) {
      const send = (id, command, value = 0) => change({ op: "media", kind, id: check(id), command, value });
      api[kind] = {
        play: id => send(id, "play"), pause: id => send(id, "pause"),
        seek: (id, seconds) => send(id, "seek", seconds),
        setVolume: (id, volume) => send(id, "volume", volume)
      };
    }
  }
  const timers = new Map();
  if (allowed("events")) {
    api.viewport = config.viewport;
    let timerId = 0;
    function schedule(fn, ms = 0, repeat, args) {
      if (typeof fn !== "function" || !Number.isFinite(ms) || timers.size >= ${maxTimers})
        throw new TypeError("Invalid timer");
      const delay = Math.max(16, Math.min(86400000, Math.round(ms)));
      timers.set(++timerId, { fn, args, due: Date.now() + delay, interval: repeat ? delay : 0 });
      return timerId;
    }
    globalThis.setTimeout = (fn, ms, ...args) => schedule(fn, ms, false, args);
    globalThis.setInterval = (fn, ms, ...args) => schedule(fn, ms, true, args);
    globalThis.clearTimeout = globalThis.clearInterval = id => { timers.delete(id) };
    api.timer = { setTimeout, setInterval, clearTimeout, clearInterval };
  }
  async function runTimers(now) {
    for (const [id, timer] of [...timers]) {
      if (timer.due > now || !timers.has(id)) continue;
      if (timer.interval) timer.due = now + timer.interval;
      else timers.delete(id);
      await timer.fn(...timer.args);
    }
  }
  async function updateSettings(next) {
    const updates = Object.entries(next).filter(([key, value]) => config.settings[key] !== value);
    Object.assign(config.settings, next);
    for (const [key, value] of updates) await notify("settings:" + key, value);
  }
  if (allowed("appearance")) api.appearance = config.appearance;
  if (allowed("bookmarks")) api.bookmarks = {
    count: () => config.bookmarks.bookmarks,
    categories: () => config.bookmarks.categories,
    stats: () => ({ ...config.bookmarks }),
  };
  globalThis.console = { log(line) {
    if (typeof line === "string" && line.length <= ${logLength} && logCount < ${maxLogs}) {
      logs.push(line);
      logCount++;
    }
  }};
  globalThis.MarkDock = api;
  return {
    dispatch(json) {
      const { name, value, canvasSize } = parse(json);
      if (name === "viewport" && canvasSize) for (const resize of resizers) resize(canvasSize);
      if (name === "timer") return runTimers(value);
      if (name === "settings") return updateSettings(value);
      if (name === "frame") return animate(value);
      if (name === "canvas") {
        const { index, ...event } = value;
        return notify("canvas:" + index + ":" + event.type, event);
      }
      if (name === "viewport" || name === "appearance") api[name] = value;
      if (name === "bookmarks") config.bookmarks = value;
      return notify(name === "action" ? "action:" + value : name, value);
    },
    flush() {
      const watch = allowed("events") ? ["time", "pointermove"].filter(key => listeners.has(key)) : [];
      if (frames.size) watch.push("frame");
      if (allowed("canvas") && allowed("events") && [...listeners.keys()].some(key => key.startsWith("canvas:")))
        watch.push("canvas");
      const storage = dirty ? stringify(values) : undefined;
      dirty = false;
      return stringify({ type: "complete", changes: changes.splice(0), logs: logs.splice(0), watch, storage,
        timers: timers.size ? { count: timers.size, due: Math.min(...[...timers.values()].map(t => t.due)) } : undefined,
        draw: draw.length ? draw.splice(0) : undefined });
    }
  };
})`;
