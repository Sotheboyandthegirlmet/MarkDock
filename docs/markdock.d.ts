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

export type Permission = keyof Features;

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
  & ("ui" extends P ? Features["ui"] : {});
