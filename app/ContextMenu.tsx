"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Bookmark, Category } from "./model";

export type Menu = {
  x: number;
  y: number;
  book?: Bookmark;
  cat?: Category;
  kind?: "sort" | "add" | "categories";
  trigger: HTMLElement;
};

export function ContextMenu({
  menu,
  children,
  close,
}: {
  menu: Menu;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const bounds = el.getBoundingClientRect();
    const anchor = menu.trigger.getBoundingClientRect();
    const x = menu.kind ? anchor.left + (anchor.width - bounds.width) / 2 : menu.x;
    const y = menu.kind
      ? anchor.top > bounds.height + 18
        ? anchor.top - bounds.height - 18
        : anchor.bottom + 6
      : menu.y;
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8)) + "px";
    el.style.top = Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8)) + "px";
    el.querySelector("button")?.focus({ preventScroll: true });
    const dismiss = (e: Event) => {
      if (!el.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("scroll", dismiss, true);
    const source = menu.trigger.ownerDocument;
    if (source !== document) source.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("scroll", dismiss, true);
      if (source !== document) source.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", close);
    };
  }, [menu, close]);
  return (
    <div
      ref={ref}
      className={menu.kind === "categories" ? "context jumpMenu" : "context"}
      role="menu"
      aria-label={menu.kind === "categories" ? "分类快速跳转" : "快捷操作"}
      onContextMenu={(e) => e.preventDefault()}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onClick={(e) => {
        if ((e.target as Element).closest("button")) close();
      }}
      onKeyDown={(e) => {
        const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
          menu.trigger.focus({ preventScroll: true });
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          buttons[(i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
        }
      }}
    >
      {children}
    </div>
  );
}
