const pad = (n: number) => String(n).padStart(2, "0");

// Calendar progress follows the local wall clock, even on daylight-saving days.
export function localTime(now: Date) {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const weekday = now.getDay() || 7;
  const hour = now.getHours();
  const hour12 = hour % 12 || 12;
  const minute = now.getMinutes();
  const second = now.getSeconds();
  const minuteProgress = second / 60;
  const hourProgress = (minute + minuteProgress) / 60;
  const dayProgress = (hour + hourProgress) / 24;
  const daysInMonth = new Date(year, month, 0).getDate();
  const daysInYear = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
  const dayOfYear = (Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86400000 + 1;
  const period =
    hour < 6 || hour >= 22 ? "night" : hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  const season = ["winter", "spring", "summer", "autumn"][Math.floor((month % 12) / 3)];
  const ampm = hour < 12 ? "AM" : "PM";
  const time = pad(hour) + ":" + pad(minute);
  const text = new Map([
    ["time", time],
    ["time.seconds", time + ":" + pad(second)],
    ["time12", pad(hour12) + ":" + pad(minute) + " " + ampm],
    ["hour", pad(hour)],
    ["hour12", pad(hour12)],
    ["minute", pad(minute)],
    ["second", pad(second)],
    ["ampm", ampm],
    ["date", year + "-" + pad(month) + "-" + pad(day)],
    ["year", String(year)],
    ["month", pad(month)],
    ["day", pad(day)],
    ["weekday", "星期" + "一二三四五六日"[weekday - 1]],
    ["period", period],
    ["season", season],
    ["greeting", { morning: "早上好", afternoon: "下午好", evening: "晚上好", night: "夜深了" }[period]],
  ]);
  const css = {
    "--year": year,
    "--month": month,
    "--day": day,
    "--weekday": weekday,
    "--day-of-year": dayOfYear,
    "--days-in-month": daysInMonth,
    "--days-in-year": daysInYear,
    "--hour": hour,
    "--hour12": hour12,
    "--minute": minute,
    "--second": second,
    "--minute-progress": minuteProgress,
    "--hour-progress": hourProgress,
    "--day-progress": dayProgress,
    "--week-progress": (weekday - 1 + dayProgress) / 7,
    "--month-progress": (day - 1 + dayProgress) / daysInMonth,
    "--year-progress": (dayOfYear - 1 + dayProgress) / daysInYear,
    "data-period": period,
    "data-season": season,
    "data-ampm": ampm,
    "data-month": month,
    "data-day": day,
    "data-weekday": weekday,
    "data-weekend": weekday >= 6,
    "data-hour": hour,
    "data-minute": minute,
    "data-second": second,
  };
  return { text, css };
}

type Values = Record<string, string | number | boolean>;

// Limit inherited style changes to fields actually referenced by the theme.
function bindValues(page: HTMLElement, used: Set<string>, initial: Values) {
  const keys = Object.keys(initial).filter((key) => used.has(key));
  const previous = new Map<string, string>();
  function update(values: Values) {
    for (const key of keys) {
      const value = String(values[key]);
      if (previous.get(key) === value) continue;
      previous.set(key, value);
      if (key.startsWith("--")) page.style.setProperty(key, value);
      else page.setAttribute(key, value);
    }
  }
  function clear() {
    for (const key of keys) {
      if (key.startsWith("--")) page.style.removeProperty(key);
      else page.removeAttribute(key);
    }
  }
  return { keys, update, clear };
}

export function createThemeClock() {
  let current = localTime(new Date());
  const subscribers = new Set<() => void>();
  return {
    read: (key: string) => current.text.get(key),
    subscribe(listener: () => void) {
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    },
    mount(page: HTMLElement, used: Set<string>, template: string) {
      const { keys, update, clear } = bindValues(page, used, current.css);
      const fields = Array.from(template.matchAll(/{{\s*([\w.]+)\s*}}/g), (m) => m[1]).filter((key) =>
        current.text.has(key),
      );
      if (!keys.length && !fields.length) return;
      const seconds =
        fields.some((key) => key === "second" || key === "time.seconds") ||
        keys.some((key) => key.endsWith("-second") || key.endsWith("-progress"));
      const interval = seconds ? 1000 : 60000;
      let timer: ReturnType<typeof setTimeout>;
      function tick() {
        clearTimeout(timer);
        const now = new Date();
        current = localTime(now);
        update(current.css);
        for (const notify of subscribers) notify();
        if (!document.hidden) timer = setTimeout(tick, interval - (now.getTime() % interval));
      }
      tick();
      document.addEventListener("visibilitychange", tick);
      return () => {
        document.removeEventListener("visibilitychange", tick);
        clearTimeout(timer);
        clear();
      };
    },
  };
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));

function mountViewport(page: HTMLElement, used: Set<string>) {
  const trackScroll = ["--scroll-y", "--scroll-max", "--scroll-progress", "data-scrolled"].some((key) =>
    used.has(key),
  );
  const doc = page.ownerDocument;
  const win = doc.defaultView!;
  let pointer: { x: number; y: number } | null = null;
  let frame = 0;
  function values() {
    const width = win.innerWidth;
    const height = win.innerHeight;
    const x = pointer ? clamp(pointer.x / Math.max(1, width)) : 0.5;
    const y = pointer ? clamp(pointer.y / Math.max(1, height)) : 0.5;
    const root = doc.documentElement;
    const max = trackScroll ? Math.max(0, root.scrollHeight - root.clientHeight) : 0;
    const scroll = trackScroll ? Math.max(0, Math.min(win.scrollY, max)) : 0;
    return {
      "--viewport-width": width,
      "--viewport-height": height,
      "--mouse-x": x,
      "--mouse-y": y,
      "--mouse-x-px": x * width,
      "--mouse-y-px": y * height,
      "--scroll-y": scroll,
      "--scroll-max": max,
      "--scroll-progress": max ? scroll / max : 0,
      "data-pointer-inside": !!pointer,
      "data-orientation": width > height ? "landscape" : "portrait",
      "data-scrolled": scroll > 0,
    };
  }
  const initial = values();
  const { keys, update, clear } = bindValues(page, used, initial);
  if (!keys.length) return;
  const trackPointer = keys.some((key) => key.startsWith("--mouse-") || key === "data-pointer-inside");
  update(initial);
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      update(values());
    });
  }
  function move(event: PointerEvent) {
    if (!event.isPrimary) return;
    pointer = event.type === "pointerleave" || event.type === "pointercancel"
      ? null
      : { x: event.clientX, y: event.clientY };
    schedule();
  }
  const events = ["pointerenter", "pointermove", "pointerdown", "pointerleave", "pointercancel"] as const;
  const observer = trackScroll ? new ResizeObserver(schedule) : null;
  observer?.observe(doc.body);
  observer?.observe(page);
  win.addEventListener("resize", schedule);
  if (trackScroll) win.addEventListener("scroll", schedule);
  if (trackPointer) for (const type of events) doc.addEventListener(type, move, { passive: true });
  return () => {
    observer?.disconnect();
    win.removeEventListener("resize", schedule);
    win.removeEventListener("scroll", schedule);
    for (const type of events) doc.removeEventListener(type, move);
    cancelAnimationFrame(frame);
    clear();
  };
}

export function mountDynamicTheme(
  page: HTMLElement,
  clock: ReturnType<typeof createThemeClock>,
  template: string,
  css: string,
) {
  const used = new Set<string>();
  for (const match of css.matchAll(/var\(\s*(--[\w-]+)|\[\s*(data-[\w-]+)/g)) {
    used.add(match[1] ?? match[2]);
  }
  const stopTime = clock.mount(page, used, template);
  const stopViewport = mountViewport(page, used);
  return () => {
    stopTime?.();
    stopViewport?.();
  };
}
