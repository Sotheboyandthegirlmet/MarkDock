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
  themed,
}: {
  menu: Menu;
  children: ReactNode;
  close: () => void;
  themed: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const doc = el.ownerDocument;
    const win = doc.defaultView!;
    const position = () => {
      const anchor = menu.trigger.getBoundingClientRect();
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      const x = menu.kind ? anchor.left + (anchor.width - width) / 2 : menu.x;
      const y = menu.kind
        ? anchor.top > height + 18 ? anchor.top - height - 18 : anchor.bottom + 6
        : menu.y;
      el.style.left = Math.max(8, Math.min(x, doc.documentElement.clientWidth - width - 8)) + "px";
      el.style.top = Math.max(8, Math.min(y, win.innerHeight - height - 8)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    el.querySelector("button")?.focus({ preventScroll: true });
    const dismiss = (e: Event) => {
      if (!el.contains(e.target as Node)) close();
    };
    // v1 triggers can live in a different document. Parent preview controls also dismiss v2 menus.
    const documents = new Set([document, doc, menu.trigger.ownerDocument]);
    for (const target of documents) {
      target.addEventListener("pointerdown", dismiss, true);
      target.addEventListener("scroll", dismiss, true);
    }
    win.addEventListener("resize", close);
    return () => {
      observer.disconnect();
      for (const target of documents) {
        target.removeEventListener("pointerdown", dismiss, true);
        target.removeEventListener("scroll", dismiss, true);
      }
      win.removeEventListener("resize", close);
    };
  }, [menu, close]);
  return (
    <div
      ref={ref}
      className={themed ? "ls-context-menu" : menu.kind === "categories" ? "context jumpMenu" : "context"}
      data-target={menu.kind ?? (menu.book ? "bookmark" : menu.cat ? "category" : "page")}
      role="menu"
      aria-label={menu.kind === "categories" ? "分类快速跳转" : "快捷操作"}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
      }}
      onClick={(e) => {
        if ((e.target as Element).closest("button")) close();
      }}
      onKeyDown={(e) => {
        const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
        const i = buttons.indexOf(e.currentTarget.ownerDocument.activeElement as HTMLButtonElement);
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
          menu.trigger.focus({ preventScroll: true });
        }
        if (buttons.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
          e.preventDefault();
          buttons[(i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
        }
      }}
    >
      {children}
    </div>
  );
}
