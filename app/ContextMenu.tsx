"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { Bookmark, Category } from "./model";
import type { RenderComponent } from "./themes/ThemePage";

export type MenuItem = {
  action: string;
  icon: ReactNode;
  label: string;
  run: () => void;
  active?: boolean;
  danger: boolean;
  count?: number;
};

export type Menu = {
  x: number;
  y: number;
  book?: Bookmark;
  cat?: Category;
  kind?: "sort" | "add" | "categories";
  trigger: HTMLElement;
  fromPointer: boolean;
};

export function contextMenuProps(open: React.MouseEventHandler) {
  return {
    onContextMenu: open,
    onPointerDown(e: React.PointerEvent) {
      // A menu rendered inside the theme page must not open the page menu.
      if (e.button === 2 && !(e.target as Element).closest('[role="menu"]')) open(e);
    },
  };
}

export function ContextMenu({
  menu,
  items,
  render,
  close,
  themed,
}: {
  menu: Menu;
  items: (MenuItem | null)[];
  render?: RenderComponent;
  close: () => void;
  themed: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const component = menu.kind === "categories" ? "category-menu" :
    menu.kind === "sort" ? "sort-menu" : menu.kind === "add" ? "add-menu" : "context-menu";
  const title = menu.kind === "categories" ? "分类快速跳转" : menu.book?.name ?? menu.cat?.name;
  const label = title ?? (menu.kind === "sort" ? "排序" : menu.kind === "add" ? "新建" : "快捷操作");

  // Named loops claim existing actions only. The default loop retains all others.
  function rows(content?: (item: MenuItem) => ReactNode, className = "", names?: string[], reserved?: Set<string>) {
    const group = names ? names.flatMap((name) => items.filter((item) => item?.action === name)) :
      reserved?.size ? items.filter((item) => item && !reserved.has(item.action)) : items;
    return group.map((item, i) => {
      if (!item) return <hr key={i} className="ls-menu-divider" />;
      const icon = <span className="ls-menu-icon">{item.icon}</span>;
      return (
        <button
          type="button"
          key={item.action + i}
          role="menuitem"
          aria-label={item.count === undefined ? item.label : item.label + " · " + item.count}
          className={themed ? ("ls-menu-item " + className).trim() : item.danger ? "danger" : ""}
          data-action={item.action}
          data-active={item.active}
          data-danger={item.danger}
          onClick={item.run}
        >
          {content ? content(item) : (
            <>
              {themed || item.count !== undefined ? icon : item.icon}
              <span className={themed ? "ls-menu-label" : "truncate"}>{item.label}</span>
              {item.count !== undefined && <small className="ls-menu-count">{item.count}</small>}
            </>
          )}
        </button>
      );
    });
  }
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
    // Keep Escape and arrow keys in the menu without highlighting a pointer user's first item.
    const target = menu.fromPointer ? el : el.querySelector("button") ?? el;
    target.focus({ preventScroll: true });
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
      tabIndex={-1}
      aria-label={label}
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
          const next = e.key === "ArrowDown" ? i + 1 : i <= 0 ? buttons.length - 1 : i - 1;
          buttons[next % buttons.length].focus();
        }
      }}
    >
      {render?.(component, { title: label, rows }) ?? (
        <>
          {title && <small className="ls-menu-title truncate">{title}</small>}
          {rows()}
        </>
      )}
    </div>
  );
}
