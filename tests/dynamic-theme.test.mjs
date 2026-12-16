import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createThemeClock, localTime, mountDynamicTheme } from "../app/themes/dynamic.ts";

test("本地时间按自然日计算，支持闰日、周日和跨年", () => {
  const leap = localTime(new Date(2024, 1, 29, 12, 0, 0));
  assert.equal(leap.text.get("date"), "2024-02-29");
  assert.equal(leap.text.get("time12"), "12:00 PM");
  assert.equal(leap.text.get("weekday"), "星期四");
  assert.equal(leap.css["--days-in-month"], 29);
  assert.equal(leap.css["--days-in-year"], 366);
  assert.equal(leap.css["--day-of-year"], 60);
  assert.equal(leap.css["--day-progress"], 0.5);
  assert.equal(leap.css["--week-progress"], 3.5 / 7);
  assert.equal(leap.css["--month-progress"], 28.5 / 29);
  assert.equal(leap.css["--year-progress"], 59.5 / 366);
  const sunday = localTime(new Date(2023, 11, 31, 23, 59, 59));
  assert.equal(sunday.css["data-weekend"], true);
  assert.equal(sunday.css["--weekday"], 7);
  assert.equal(sunday.css["--day-of-year"], 365);
  assert.ok(sunday.css["--year-progress"] < 1);
  const january = localTime(new Date(2024, 0, 1));
  assert.equal(january.text.get("time12"), "12:00 AM");
  assert.equal(january.css["--year-progress"], 0);
  assert.equal(january.css["--week-progress"], 0);
  assert.equal(january.css["data-weekend"], false);
});

test("时段和季节边界与主题规范一致", () => {
  for (const [hour, period] of [[5, "night"], [6, "morning"], [12, "afternoon"], [18, "evening"], [22, "night"]]) {
    const { css, text } = localTime(new Date(2026, 0, 1, hour));
    assert.equal(css["data-period"], period);
    assert.equal(text.get("period"), period);
  }
  for (const [month, season] of [[3, "spring"], [6, "summer"], [9, "autumn"], [12, "winter"]]) {
    assert.equal(localTime(new Date(2026, month - 1, 1)).css["data-season"], season);
  }
});

function setup(t) {
  const { window } = new JSDOM("<div></div>", { pretendToBeVisual: true });
  global.document = window.document;
  t.after(() => {
    window.close();
    delete global.document;
  });
  return { window, page: document.querySelector("div"), clock: createThemeClock() };
}

test("时钟对齐秒边界，隐藏后暂停，恢复和取消预览均不残留旧值", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date(2026, 11, 31, 23, 59, 59, 750) });
  const { window, page, clock } = setup(t);
  const stop = mountDynamicTheme(page, clock, "{{ time.seconds }}", "[data-day]{opacity:var( --day-progress )}");
  assert.equal(page.dataset.day, "31");
  assert.equal(page.style.getPropertyValue("--year"), "");
  assert.equal(clock.read("time.seconds"), "23:59:59");
  t.mock.timers.tick(250);
  assert.equal(clock.read("time.seconds"), "00:00:00");
  assert.equal(clock.read("date"), "2027-01-01");
  assert.equal(page.dataset.day, "1");
  assert.equal(page.style.getPropertyValue("--day-progress"), "0");
  function hide(value) {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new window.Event("visibilitychange"));
  }
  hide(true);
  t.mock.timers.tick(5000);
  assert.equal(clock.read("second"), "00");
  hide(false);
  assert.equal(clock.read("second"), "05");
  stop();
  hide(false);
  t.mock.timers.tick(1000);
  assert.equal(clock.read("second"), "05");
  assert.equal(page.dataset.day, undefined);
  assert.equal(page.style.getPropertyValue("--day-progress"), "");
});

test("静态主题不启动时钟，分钟文本与秒文本各自按需刷新", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: new Date(2026, 0, 1, 8, 1, 58) });
  const { page, clock } = setup(t);
  let updates = 0;
  const unsubscribe = clock.subscribe(() => updates++);
  const cancel = mountDynamicTheme(page, clock, "{{ name }}", ".card {color:var(--accent)}");
  t.mock.timers.tick(60000);
  assert.equal(updates, 0);
  cancel();
  const stop = mountDynamicTheme(page, clock, "{{ time }}", "");
  t.mock.timers.tick(1000);
  assert.equal(updates, 1);
  t.mock.timers.tick(1000);
  assert.equal(clock.read("time"), "08:03");
  stop();
  const end = mountDynamicTheme(page, clock, "{{ second }}", "");
  t.mock.timers.tick(1000);
  assert.equal(clock.read("second"), "01");
  unsubscribe();
  end();
});

test("指针、视口和滚动使用主题文档坐标，按帧合并并清理监听", (t) => {
  const { window, page, clock } = setup(t);
  let pending;
  global.requestAnimationFrame = (fn) => {
    assert.equal(pending, undefined);
    pending = fn;
    return 1;
  };
  global.cancelAnimationFrame = () => { pending = undefined; };
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  t.after(() => {
    delete global.requestAnimationFrame;
    delete global.cancelAnimationFrame;
    delete global.ResizeObserver;
  });
  function flush() {
    pending();
    pending = undefined;
  }
  window.innerWidth = 800;
  window.innerHeight = 600;
  Object.defineProperty(document.documentElement, "clientHeight", { value: 600 });
  const css = "[data-pointer-inside][data-orientation]{left:var(--mouse-x);top:var(--mouse-y-px);opacity:var(--scroll-progress)}";
  const stop = mountDynamicTheme(page, clock, "", css);
  const get = (key) => page.style.getPropertyValue(key);
  assert.equal(get("--mouse-x"), "0.5");
  assert.equal(get("--scroll-progress"), "0");
  assert.equal(page.dataset.orientation, "landscape");
  Object.defineProperty(document.documentElement, "scrollHeight", { value: 1600 });
  window.scrollY = 300;
  window.dispatchEvent(new window.Event("scroll"));
  document.dispatchEvent(new window.PointerEvent("pointermove", { clientX: 200, clientY: 80, isPrimary: true }));
  flush();
  assert.equal(get("--mouse-x"), "0.25");
  assert.equal(get("--mouse-y-px"), "80");
  assert.equal(get("--scroll-progress"), "0.3");
  assert.equal(page.dataset.pointerInside, "true");
  window.innerWidth = 400;
  window.dispatchEvent(new window.Event("resize"));
  document.dispatchEvent(new window.PointerEvent("pointerleave", { isPrimary: true }));
  flush();
  assert.equal(page.dataset.pointerInside, "false");
  assert.equal(page.dataset.orientation, "portrait");
  assert.equal(get("--mouse-y-px"), "300");
  window.dispatchEvent(new window.Event("scroll"));
  stop();
  window.dispatchEvent(new window.Event("resize"));
  assert.equal(pending, undefined);
  assert.equal(get("--mouse-x"), "");
});
