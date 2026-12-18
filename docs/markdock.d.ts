/** MarkDock v3 theme.js. Authoring only. Keep this file out of the theme ZIP. */
export type Scalar = string | number | boolean | null;
export type Json = Scalar | Json[] | { [key: string]: Json };
export type Stats = { bookmarks: number; categories: number; pinned: number; starred: number };
export type Viewport = { width: number; height: number; scrollY: number };
export type Appearance = { dark: boolean; accent: string; layout: "grid" | "list" };
export type ThemeEvents = {
  ready: void;
  suspend: void;
  resume: void;
  dispose: void;
  time: number;
  viewport: Viewport;
  appearance: Appearance;
  bookmarks: Stats;
  pointermove: { x: number; y: number; clientX: number; clientY: number };
  [action: `action:${string}`]: string;
};

type Listener<K extends string> = (value: K extends keyof ThemeEvents ? ThemeEvents[K] : unknown) => unknown;
type Unsubscribe = () => void;
type Variable = `--theme-${string}`;
type CSSValue = string | number | null;
interface Subscription {
  on<K extends string>(name: K, callback: Listener<K>): Unsubscribe;
  once<K extends string>(name: K, callback: Listener<K>): Unsubscribe;
  off<K extends string>(name: K, callback: Listener<K>): void;
}

export type CanvasPointer = {
  type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel" | "pointerleave";
  pointerType: "mouse" | "pen" | "touch";
  x: number;
  y: number;
  buttons: number;
};
export interface ThemeGradient {
  addColorStop(offset: number, color: string): void;
}
export type ThemeCanvas<P extends Permission> = {
  readonly name: string;
  /** Drawing pixels. Auto-sized layers can change dimensions before a viewport event. */
  readonly width: number;
  readonly height: number;
  getContext(kind: "2d"): ThemeContext2D<P>;
} & (("events" extends P ? {
  readonly layer: "inline";
  on(type: CanvasPointer["type"], fn: (event: CanvasPointer) => unknown): Unsubscribe;
} : { readonly layer: "inline" }) | {
  readonly layer: "background" | "foreground";
  readonly on?: never;
});

type ImagePath = `assets/${string}.${"png" | "jpg" | "jpeg" | "webp"}`;
export interface ThemeContext2D<P extends Permission> {
  readonly canvas: ThemeCanvas<P>;
  fillStyle: string | ThemeGradient;
  strokeStyle: string | ThemeGradient;
  globalAlpha: number;
  lineWidth: number;
  lineCap: "butt" | "round" | "square";
  lineJoin: "round" | "bevel" | "miter";
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  font: string;
  textAlign: "left" | "center" | "right" | "start" | "end";
  textBaseline: "top" | "hanging" | "middle" | "alphabetic" | "ideographic" | "bottom";
  imageSmoothingEnabled: boolean;
  save(): void;
  restore(): void;
  clearRect(x: number, y: number, width: number, height: number): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
  bezierCurveTo(cx1: number, cy1: number, cx2: number, cy2: number, x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  arc(x: number, y: number, radius: number, start: number, end: number, counterclockwise?: boolean): void;
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, start: number, end: number, counterclockwise?: boolean): void;
  rect(x: number, y: number, width: number, height: number): void;
  fill(): void;
  stroke(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  resetTransform(): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): ThemeGradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): ThemeGradient;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  strokeText(text: string, x: number, y: number, maxWidth?: number): void;
  drawImage(path: ImagePath, x: number, y: number): void;
  drawImage(path: ImagePath, x: number, y: number, w: number, h: number): void;
  drawImage(path: ImagePath, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number): void;
}

/** Available in theme.js only with the canvas permission. */
declare global {
  function requestAnimationFrame(callback: (time: number) => unknown): number;
  function cancelAnimationFrame(id: number): void;
}

interface Features {
  events: { viewport: Viewport };
  appearance: { appearance: Appearance };
  bookmarks: {
    bookmarks: {
      count(): number;
      categories(): number;
      stats(): Stats;
    };
  };
  storage: {
    storage: {
      get(key: string): Json | undefined;
      set(key: string, value: Json): void;
      remove(key: string): void;
      clear(): void;
    };
  };
  ui: {
    text: { set(id: string, value: Scalar): void };
    style: { set(key: Variable, value: CSSValue): void };
    ui: {
      setText(id: string, value: Scalar): void;
      setStyle(id: string, key: Variable, value: CSSValue): void;
      addClass(id: string, name: string): void;
      removeClass(id: string, name: string): void;
      toggle(id: string, name: string, enabled: boolean): void;
    };
  };
}

export type Permission = keyof Features | "canvas";

/** Use the literal union from script.permissions. Omitted permissions expose only the base API. */
export type MarkDockAPI<P extends Permission = never> = Subscription & {
  events: Subscription & { emit(name: string, value?: unknown): Promise<void> };
  state: {
    get(key: string): Exclude<Scalar, null> | undefined;
    set(key: string, value: Scalar): void;
    subscribe(key: string, callback: (value: Scalar) => void): Unsubscribe;
  };
} & ("events" extends P ? Features["events"] : {})
  & ("appearance" extends P ? Features["appearance"] : {})
  & ("bookmarks" extends P ? Features["bookmarks"] : {})
  & ("storage" extends P ? Features["storage"] : {})
  & ("canvas" extends P ? { canvas: { get(name: string): ThemeCanvas<P> | undefined } } : {})
  & ("ui" extends P ? Features["ui"] : {});
