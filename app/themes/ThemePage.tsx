"use client";
import {
  createElement, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ReactNode, type RefObject, type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import type { Bookmark, Category, Site } from "../model";
import type { Theme } from "./template";
import { createThemeClock, mountDynamicTheme } from "./dynamic";
import { finishThemeStartup } from "./startup";
import { SortArea, SortableCard } from "../SortList";
import { actionProps, type Actions } from "../Dock";
import { componentStyles } from "./componentStyles";

type Group = { cat: Category; items: Bookmark[]; hidden: boolean; draggable: boolean };
type Props = {
  theme: Theme;
  site: Site;
  frame: RefObject<HTMLIFrameElement | null>;
  groups: Group[];
  admin: boolean;
  dark: boolean;
  accent: string;
  descriptions: boolean;
  search: RefObject<HTMLInputElement | null>;
  query: string;
  setQuery: (value: string) => void;
  actions: Actions;
  controls: ReactNode;
  preview: boolean;
  menu: (event: MouseEvent, cat?: Category, book?: Bookmark) => void;
  toggle: (cat: Category) => void;
  openBook: (item: Bookmark) => void;
  reorder: (c: Category, order: number[]) => void;
  favicon: (item: Bookmark) => ReactNode;
};

const base = `
  *{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;padding-bottom:105px}
  h1,h2,h3,p{margin:0}button,input{font:inherit;color:inherit}
  button{cursor:pointer;background:none;border:0;padding:0}button:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
  .ls-group{scroll-margin-top:28px}article{position:relative;min-width:0}
  .ls-open{width:100%}.ls-menu,.grip{position:absolute;right:3px;top:3px;line-height:22px;width:23px;border-radius:5px;background:#0007;color:white}
  .grip{top:auto;bottom:3px;touch-action:none;cursor:grab}.dragging{z-index:10}
  .ls-group-menu{margin-left:8px;padding:0 6px}.favicon,.initial{display:inline-grid;place-items:center;width:30px;height:30px;object-fit:contain}
  .ls-empty{text-align:center;padding:24px}
  @media(hover:hover){article:not(:hover,:focus-within) :is(.ls-menu,.grip){opacity:0}}
  @media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important}}
`;

function ClockValue({ clock, field }: { clock: ReturnType<typeof createThemeClock>; field: string }) {
  return useSyncExternalStore(clock.subscribe, () => clock.read(field));
}

export default function ThemePage(props: Props) {
  const { theme, groups, menu, admin, query } = props;
  const defaults = theme.apiVersion === 2 ? "@layer markdock {" + base + componentStyles + "}" : base;
  const [body, setBody] = useState<HTMLElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const clock = useMemo(createThemeClock, [theme]);
  useLayoutEffect(() => {
    if (!page.current) return;
    const cleanup = mountDynamicTheme(page.current, clock, theme.root.textContent ?? "", theme.css);
    // The iframe load event only signals an empty shell. Wait for the portal and its styles.
    finishThemeStartup();
    return cleanup;
  }, [body, clock, theme]);

  function render(parent: ParentNode, group?: Group, book?: Bookmark): ReactNode {
    return Array.from(parent.childNodes, (node, i): ReactNode => {
      const c = group?.cat;
      if (node.nodeType === 3) {
        const text = node.textContent ?? "";
        if (!text.includes("{{")) return text;
        const fields = new Map([
          ["site.name", props.site.name],
          ["site.description", props.site.description],
          ["name", book?.name ?? c?.name],
          ["count", String(group?.items.length ?? 0)],
          ["description", !book || !props.descriptions ? "" : book.url ? book.description : "需要密码访问"],
        ]);
        return text.split(/{{\s*([\w.]+)\s*}}/g).map((part, index) => {
          if (index % 2 === 0) return part;
          if (clock.read(part) !== undefined) return <ClockValue key={index} clock={clock} field={part} />;
          return fields.get(part) ?? "";
        });
      }
      if (node.nodeType !== 1) return null;
      const el = node as Element;
      const name = el.getAttribute("name") || "";
      const className = el.className;
      const tag = el.localName;
      switch (tag) {
        case "ls-dock":
          return null;
        case "ls-search":
          return (
            <input
              key={i}
              type="search"
              aria-label="搜索书签"
              className={className}
              ref={props.search}
              autoComplete="off"
              placeholder="搜索书签…"
              value={query}
              onChange={(e) => props.setQuery(e.target.value)}
            />
          );
        case "ls-action":
          return (
            <button
              key={i}
              className={theme.apiVersion === 2 ? ("ls-action " + className).trim() : className}
              {...actionProps(props.actions, name)}
            >
              {el.textContent || name}
            </button>
          );
        case "ls-if": {
          const visible = {
            admin,
            pinned: c?.id === 0,
            starred: book?.starred,
            locked: book?.access === "password",
            private: book?.access === "private",
          };
          return visible[name as keyof typeof visible] ? (
            <span key={i} className={className}>
              {render(el, group, book)}
            </span>
          ) : null;
        }
        case "ls-groups":
          return groups.length ? (
            groups.map((g) => (
              <section
                key={g.cat.id}
                id={"group-" + g.cat.id}
                data-pinned={g.cat.id === 0}
                className={"ls-group " + className}
              >
                {render(el, g)}
              </section>
            ))
          ) : (
            <p key={i} className="ls-empty">
              {query ? "没有找到相关书签" : "暂无书签"}
            </p>
          );
        case "ls-category":
          return c && group ? (
            <div key={i} onContextMenu={(e) => menu(e, c)}>
              <button className={className} aria-expanded={!group.hidden} onClick={() => props.toggle(c)}>
                {el.textContent ? render(el, group) : c.name}
              </button>
              <button className="ls-group-menu" aria-label={"管理" + c.name} onClick={(e) => menu(e, c)}>
                ···
              </button>
            </div>
          ) : null;
        case "ls-bookmark": {
          if (!group || !c || group.hidden) return null;
          const cards = group.items.map((item) => {
            const show = (e: MouseEvent) => menu(e, c, item);
            const content = (
              <>
                <button
                  className={"ls-open " + className}
                  aria-label={item.name}
                  onClick={() => props.openBook(item)}
                >
                  {render(el, group, item)}
                </button>
                <button className="ls-menu" aria-label={"书签操作 " + item.name} onClick={show}>
                  ···
                </button>
              </>
            );
            return group.draggable ? (
              <SortableCard item={item} key={item.id} onMenu={show}>
                {content}
              </SortableCard>
            ) : (
              <article key={item.id} onContextMenu={show}>
                {content}
              </article>
            );
          });
          return group.draggable ? (
            <SortArea
              key={i}
              ids={group.items.map((item) => item.id)}
              move={(order) => props.reorder(c, order)}
            >
              {cards}
            </SortArea>
          ) : (
            cards
          );
        }
        case "ls-favicon":
          return book ? (
            <span key={i} className={className}>
              {props.favicon(book)}
            </span>
          ) : null;
        case "br":
        case "hr":
          return createElement(tag, { key: i, className });
        default:
          return createElement(tag, { key: i, className }, render(el, group, book));
      }
    });
  }

  // Only this constant shell enters srcDoc. Theme nodes and CSS are mounted as DOM and text.
  const shell = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data: ${location.origin}/logos/; font-src data:; base-uri 'none'; form-action 'none'"></head><body></body></html>`;
  return (
    <>
      <iframe
        className="themeFrame"
        style={!body ? { backgroundColor: theme.background } : undefined}
        title={theme.name}
        sandbox="allow-same-origin"
        srcDoc={shell}
        ref={props.frame}
        onLoad={(e) => setBody(e.currentTarget.contentDocument?.body ?? null)}
      />
      {body &&
        createPortal(
          <div
            ref={page}
            className="ls-page"
            data-dark={props.dark}
            style={{ "--accent": props.accent } as React.CSSProperties}
            data-admin={theme.apiVersion === 2 ? admin : undefined}
            data-preview={theme.apiVersion === 2 ? props.preview : undefined}
            onContextMenu={(e) => menu(e)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                props.search.current?.focus();
                props.search.current?.select();
              }
              if (e.key === "Escape") props.setQuery("");
            }}
          >
            <style>{defaults + theme.css}</style>
            {render(theme.root)}
            {props.controls}
          </div>,
          body,
        )}
    </>
  );
}
