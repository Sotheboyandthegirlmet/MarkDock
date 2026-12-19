"use client";
import {
  createElement, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ReactNode, type RefObject, type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import type { Bookmark, Category, Site } from "../model";
import type { ComponentName, Theme } from "./template";
import { createThemeClock, mountDynamicTheme } from "./dynamic";
import { finishThemeStartup, savePrivateStartup, saveThemeLayout } from "./startup";
import { SortArea, SortableCard } from "../SortList";
import { actionProps, commandIcon, dockCommands, type Actions } from "../Dock";
import { contextMenuProps, type MenuItem } from "../ContextMenu";
import { componentStyles } from "./componentStyles";
import { assetType } from "./assets";
import type { NativeProps } from "./markup";
import type { ThemeVariables } from "./tokens";
import type { Diagnostics } from "./sandbox/diagnostics";
import type { Settings } from "./sandbox/protocol";
import { mountScript } from "./sandbox/bridge";
import { createScriptView, type ScriptView } from "./sandbox/view";

type Group = { cat: Category; items: Bookmark[]; hidden: boolean; draggable: boolean };
type ComponentData = {
  message?: string;
  title?: string;
  rows?: (content: (item: MenuItem) => ReactNode, className: string, names?: string[], reserved?: Set<string>) => ReactNode;
  reserved?: Set<string>;
  item?: MenuItem;
  action?: keyof ReturnType<typeof dockCommands>;
};
export type RenderComponent = (name: ComponentName, data?: ComponentData) => ReactNode;

type RenderScope = {
  group?: Group;
  book?: Bookmark;
  index?: number;
  total?: number;
  data?: ComponentData;
  slotClass?: string;
  grip?: (className: string, children: ReactNode) => ReactNode;
};

type Props = {
  theme: Theme;
  scriptsEnabled: boolean;
  diagnostics: Diagnostics;
  settings?: Settings;
  reportScript: (issue: string) => void;
  startupKey?: string;
  site: Site;
  frame: RefObject<HTMLIFrameElement | null>;
  groups: Group[];
  categories: Category[];
  bookmarks: Bookmark[];
  title: string;
  matches: number;
  pending: boolean;
  choose: (id: number) => void;
  jump: (category: Category) => void;
  symbol: (category: Category) => ReactNode;
  command: (name: string, category: Category, book?: Bookmark) => MenuItem | undefined;
  admin: boolean;
  dark: boolean;
  accent: string;
  variables: ThemeVariables;
  descriptions: boolean;
  search: RefObject<HTMLInputElement | null>;
  query: string;
  setQuery: (value: string) => void;
  actions: Actions;
  controls: ((render: RenderComponent) => ReactNode) | null;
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

function ThemeMedia({ tag, assets, attributes, className, children }: {
  tag: "video" | "audio";
  assets: Theme["assets"];
  attributes: NativeProps;
  className: string;
  children: ReactNode;
}) {
  const { src, autoPlay, ...rest } = attributes;
  const path = String(src);
  const bytes = assets[path] as Uint8Array<ArrayBuffer>;
  const ref = useRef<HTMLMediaElement>(null);
  useLayoutEffect(() => {
    const player = ref.current!;
    const url = URL.createObjectURL(new Blob([bytes], { type: assetType(path) || "" }));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const play = !!autoPlay && !reduced.matches;
      if (autoPlay && !play && !player.controls) {
        player.removeAttribute("src");
        player.load();
      } else {
        player.src = url;
        // Sandboxed frames can suppress declarative autoplay even for muted video.
        if (play) void player.play().catch(() => {});
      }
    };
    update();
    if (autoPlay) reduced.addEventListener("change", update);
    return () => {
      reduced.removeEventListener("change", update);
      player.removeAttribute("src");
      player.load();
      URL.revokeObjectURL(url);
    };
  }, [tag, path, bytes, autoPlay, rest.controls]);
  return createElement(tag, { ...rest, className, ref }, children);
}

function ScriptTarget({ view, id, tag, attributes, className, children, action }: {
  action: (id: string, trusted: boolean) => void;
  view: ScriptView; id: string; tag: string; attributes: NativeProps; className: string; children: ReactNode;
}) {
  const item = useSyncExternalStore(view.subscribe, () => view.read(id));
  const classes = new Set(className.split(/\s+/).filter(Boolean));
  item?.classes?.forEach((active, key) => active ? classes.add(key) : classes.delete(key));
  const style = item?.style ? { ...(attributes.style as React.CSSProperties), ...item.style } : attributes.style;
  const button = tag === "button" ? {
    type: "button", "data-theme-action": id, onClick: (event: MouseEvent) => action(id, event.isTrusted)
  } : {};
  return createElement(tag, { ...attributes, ...button, className: [...classes].join(" "), style },
    item?.text ?? children,
    item?.children?.map(child => <ScriptTarget key={child.id} view={view} id={child.id} tag={child.tag}
      action={action} className="" attributes={{ "data-theme-id": child.id }}>{null}</ScriptTarget>));
}

export default function ThemePage(props: Props) {
  const { theme, groups, menu, admin, query } = props;
  const defaults = theme.apiVersion >= 2 ? "@layer markdock {" + base + componentStyles + "}" : base;
  const [body, setBody] = useState<HTMLElement | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const layers = useRef<HTMLDivElement>(null);
  const clock = useMemo(createThemeClock, [theme]);
  useLayoutEffect(() => {
    if (!page.current) return;
    const text = [theme.root, ...Object.values(theme.components)].map((root) => root.textContent).join("\n");
    return mountDynamicTheme(page.current, clock, text, theme.css);
  }, [body, clock, theme]);

  const { startupKey, dark } = props;
  useEffect(() => {
    if (!body || !startupKey || !page.current) return;
    if (startupKey.startsWith("private:")) return savePrivateStartup(startupKey, theme, page.current);
    let timer: number;
    const record = () => {
      const node = page.current;
      if (node && node.dataset.filter === "all" && node.dataset.searching === "false") {
        saveThemeLayout(node, startupKey);
      }
    };
    const resize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(record, 120);
    };
    record();
    window.addEventListener("resize", resize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", resize);
    };
  }, [body, startupKey, dark, theme]);

  const { actions, bookmarks, categories, pending } = props;
  const commands = dockCommands(actions, actions.layout);
  const starred = bookmarks.filter((b) => b.starred).length;
  const pinned = bookmarks.filter((b) => b.pin !== null).length;
  const { scriptsEnabled, reportScript, diagnostics } = props;
  const view = useMemo(() => createScriptView(theme.targets), [theme, body, diagnostics]);
  const controller = useRef<ReturnType<typeof mountScript>>(undefined);
  const [status, setStatus] = useState<{ view: ScriptView; active: boolean }>();
  const ready = status?.view === view && status.active;
  const hasLayers = scriptsEnabled && !!theme.script && theme.canvases.some(c => c.layer);
  const background = hasLayers && theme.canvases.some(c => c.layer === "background");
  const hasBackground = ready && background;
  useLayoutEffect(() => {
    // The iframe loads an empty shell. A native background also needs its first Worker batch.
    if (!page.current || document.documentElement.dataset.themeLoading !== "pending") return;
    if (!background || status?.view === view) return finishThemeStartup(document.documentElement, true);
    // Keep the static board usable even if the browser is slow to start a Worker.
    const fallback = window.setTimeout(() => finishThemeStartup(document.documentElement, true), 750);
    return () => window.clearTimeout(fallback);
  }, [body, background, status, view]);
  const snapshot = {
    settings: props.settings,
    preview: props.preview,
    appearance: { dark, accent: props.accent, layout: actions.layout },
    bookmarks: { bookmarks: bookmarks.length, categories: categories.length, starred, pinned },
  };
  useLayoutEffect(() => {
    reportScript("");
    setStatus(undefined);
    if (!page.current || !body || !scriptsEnabled || theme.apiVersion !== 3 || !theme.script) return;
    controller.current = mountScript(page.current, layers.current, theme, view, snapshot, reportScript,
      active => setStatus({ view, active }), diagnostics);
    return () => {
      controller.current?.stop();
      controller.current = undefined;
    };
    // Applying this preview and updating board data must keep the same VM.
  }, [theme, body, scriptsEnabled, view, reportScript, diagnostics]);
  useLayoutEffect(() => { controller.current?.update(snapshot); });
  const directory = useMemo(() => {
    if (!theme.root.querySelector("ls-categories")) return [];
    const byId = new Map<number, Bookmark[]>();
    for (const b of bookmarks) {
      if (!byId.has(b.category)) byId.set(b.category, []);
      byId.get(b.category)!.push(b);
    }
    return categories.map((cat) => ({ cat, items: byId.get(cat.id) ?? [], hidden: false, draggable: false }));
  }, [bookmarks, categories, theme]);
  function searchInput(className: string) {
    return <input type="search" aria-label="搜索书签" className={className} ref={props.search}
      autoComplete="off" placeholder="搜索书签…" value={query} onChange={(e) => props.setQuery(e.target.value)} />;
  }
  function empty() {
    const favorite = actions.filter === "starred";
    const component = query ? "states/no-results" : favorite ? "states/no-starred" : "states/empty";
    const template = theme.components[component] ?? theme.components["states/empty"];
    if (template) return render(template);
    const message = query ? "没有找到相关书签" : favorite && theme.apiVersion >= 2 ? "暂无星标书签" : "暂无书签";
    if (theme.apiVersion === 1) return <p className="ls-empty">{message}</p>;
    return <div className="ls-empty">{message}
      {!query && actions.filter === "all" &&
        <button className="ls-empty-action" {...actionProps(actions, "add-category")}>新建分类</button>}
    </div>;
  }
  const renderComponent: RenderComponent = (name, data = {}) => {
    const root = theme.components[name];
    if (!root) return null;
    if (data.rows) {
      const named = Array.from(root.querySelectorAll("ls-menu-items[name]"));
      const reserved = new Set(named.flatMap((loop) => loop.getAttribute("name")!.trim().split(/\s+/)));
      return render(root, { data: { ...data, reserved } });
    }
    return render(root, { data });
  };
  function render(parent: ParentNode, scope: RenderScope = {}): ReactNode {
    const { group, book, data } = scope;
    return Array.from(parent.childNodes, (node, i): ReactNode => {
      const c = group?.cat;
      if (node.nodeType === 3) {
        const text = node.textContent ?? "";
        if (!text.includes("{{")) return text;
        const fields = new Map([
          ["site.name", props.site.name],
          ["site.title", props.site.title || props.site.name],
          ["page.title", props.title],
          ["page.query", query],
          ["page.sort", actions.sortLabel],
          ["page.count", String(props.matches)],
          ["total.bookmarks", String(bookmarks.length)],
          ["total.categories", String(categories.length)],
          ["total.starred", String(starred)],
          ["total.pinned", String(pinned)],
          ["category.name", c?.name],
          ["category.symbol", c?.symbol],
          ["bookmark.name", book?.name],
          ["bookmark.initial", book?.name[0]?.toUpperCase()],
          ["bookmark.access", book?.access],
          ["index", scope.index === undefined ? "" : String(scope.index + 1)],
          ["site.description", props.site.description],
          ["name", book?.name ?? c?.name],
          ["count", String(group?.items.length ?? 0)],
          ["description", !book || !props.descriptions ? "" : book.url ? book.description : "需要密码访问"],
        ]);
        if (data) {
          fields.set("menu.title", data.title);
          fields.set("item.action", data.item?.action);
          fields.set("item.label", data.item?.label);
          fields.set("item.count", data.item?.count?.toString());
          fields.set("toast.message", data.message);
          if (data.action) fields.set("action.label", commands[data.action].label);
        }
        return text.split(/{{\s*([\w.]+)\s*}}/g).map((part, index) => {
          if (index % 2 === 0) return part;
          if (clock.read(part) !== undefined) return <ClockValue key={index} clock={clock} field={part} />;
          return fields.get(part) ?? "";
        });
      }
      if (node.nodeType !== 1) return null;
      const el = node as Element;
      const name = el.getAttribute("name") || "";
      const className = el.getAttribute("class") ?? "";
      const attributes = theme.props.get(el);
      const tag = el.localName;
      switch (tag) {
        case "ls-canvas":
          if (!attributes || !scriptsEnabled || !theme.script || (status?.view === view && !status.active)) return null;
          return <img key={i} className={className} data-theme-canvas={name}
            alt="" aria-hidden="true" draggable={false} {...attributes} />;
        case "ls-button":
          return <button type="button" key={i} className={className} data-theme-action={name}
            disabled={!ready || !theme.permissions.includes("events")}
            onClick={event => controller.current?.action(name, event.isTrusted)}>{render(el, scope)}</button>;
        case "ls-dock":
          return null;
        case "ls-logo":
          return <img key={i} className={className} src={props.site.logo} alt="" />;
        case "ls-symbol":
          return c && <span key={i} className={className}>{props.symbol(c)}</span>;
        case "ls-categories":
          return directory.map((entry, index) => (
            <div key={entry.cat.id} className={className} data-selected={actions.filter === entry.cat.id}
              {...contextMenuProps((e) => menu(e, entry.cat))}>
              {render(el, { group: entry, index, total: directory.length })}
            </div>
          ));
        case "ls-filter":
        case "ls-jump":
          return c && <button key={i} className={className} aria-pressed={actions.filter === c.id}
            onClick={() => tag === "ls-jump" ? props.jump(c) : props.choose(c.id)}>
            {el.hasChildNodes() ? render(el, scope) : c.name}
          </button>;
        case "ls-search":
          return <Fragment key={i}>{theme.components.search
            ? render(theme.components.search, { slotClass: className }) : searchInput(className)}</Fragment>;
        case "ls-input":
          return <Fragment key={i}>{searchInput([scope.slotClass, className].join(" ").trim())}</Fragment>;
        case "ls-clear":
          return query ? <button key={i} className={className} aria-label="清空搜索" {...actionProps(actions, "clear")}>
            {el.hasChildNodes() ? render(el, scope) : "×"}
          </button> : null;
        case "ls-command": {
          const command = c && props.command(name, c, book);
          return command ? <button key={i} className={className} data-action={name} disabled={pending}
            data-active={command.active} data-danger={command.danger} aria-label={command.label} onClick={command.run}>
            {command.icon}<span>{command.label}</span>
          </button> : null;
        }
        case "ls-open":
          return book && <button key={i} className={["ls-open", scope.slotClass, className].join(" ").trim()}
            aria-label={book.name} onClick={() => props.openBook(book)}>
            {el.hasChildNodes() ? render(el, scope) : book.name}
          </button>;
        case "ls-toggle":
          return group && c && <button key={i} className={[scope.slotClass, className].join(" ").trim()}
            aria-expanded={!group.hidden} aria-label={c.name} onClick={() => props.toggle(c)}>
            {el.hasChildNodes() ? render(el, scope) : c.name}
          </button>;
        case "ls-more":
          return c && <button key={i} className={((book ? "ls-menu " : "ls-group-menu ") + className).trim()}
            aria-label={book ? "书签操作 " + book.name : "管理" + c.name} aria-haspopup="menu" onClick={(e) => menu(e, c, book)}>
            {el.hasChildNodes() ? render(el, scope) : "···"}
          </button>;
        case "ls-grip":
          return <Fragment key={i}>{scope.grip?.(className, el.hasChildNodes() ? render(el, scope) : null)}</Fragment>;
        case "ls-menu-items":
          return data?.rows?.((item) => render(el, { data: { ...data, item } }), className,
            name.trim() ? name.trim().split(/\s+/) : undefined, data.reserved);
        case "ls-menu-icon":
          return <span key={i} className={("ls-menu-icon " + className).trim()}>{data?.item?.icon}</span>;
        case "ls-icon":
          return (
            <span key={i} aria-hidden="true" className={((data?.action ? "ls-dock-icon " : "ls-icon ") + className).trim()}>
              {commandIcon(commands, name || data?.action)}
            </span>
          );
        case "ls-action": {
          if (["site", "sort-categories", "sort-pinned"].includes(name) && !admin) return null;
          if (name === "sort-pinned" && !pinned) return null;
          if (el.getRootNode() === theme.components.dock) {
            const action = name as keyof typeof commands;
            const label = commands[action].label;
            return (
              <button
                key={i}
                className={("ls-dock-item ls-action " + className).trim()}
                aria-label={label}
                data-label={label}
                {...actionProps(props.actions, name)}
              >
                {el.children.length || el.textContent?.trim()
                  ? render(el, { data: { ...data, action } })
                  : <span className="ls-dock-icon">{commandIcon(commands, name)}</span>}
              </button>
            );
          }
          return (
            <button
              key={i}
              className={theme.apiVersion >= 2 ? ("ls-action " + className).trim() : className}
              aria-label={theme.apiVersion >= 2 && !el.textContent?.trim() ? commands[name as keyof typeof commands].label : undefined}
              {...actionProps(props.actions, name)}
            >
              {theme.apiVersion >= 2 && el.hasChildNodes()
                ? render(el, { ...scope, data: { action: name as keyof typeof commands } })
                : theme.apiVersion >= 2 ? commands[name as keyof typeof commands].label : el.textContent || name}
            </button>
          );
        }
        case "ls-if": {
          const visible = {
            admin,
            dark: props.dark,
            light: !props.dark,
            guest: !admin,
            preview: props.preview,
            pending,
            searching: !!query,
            idle: !query,
            sidebar: actions.sidebar,
            grid: actions.layout === "grid",
            list: actions.layout === "list",
            descriptions: props.descriptions,
            "has-description": props.descriptions && !!book?.url && !!book.description,
            "has-pins": pinned > 0,
            "has-bookmarks": !!bookmarks.length,
            "has-categories": !!categories.length,
            "empty-group": group && !group.items.length,
            collapsed: group?.hidden,
            expanded: group && !group.hidden,
            draggable: group?.draggable,
            all: actions.filter === "all",
            "filter-starred": actions.filter === "starred",
            "filter-category": typeof actions.filter === "number",
            selected: actions.filter === c?.id,
            "sort-default": actions.sort === "default",
            "sort-name": actions.sort === "name",
            "sort-latest": actions.sort === "latest",
            first: scope.index === 0,
            last: scope.total !== undefined && scope.index === scope.total - 1,
            active: data?.action ? actionProps(props.actions, data.action)["data-active"] : data?.item?.active,
            danger: data?.item?.danger,
            "has-count": data?.item?.count !== undefined,
            pinned: c?.id === 0,
            starred: book?.starred,
            locked: book?.access === "password",
            private: book?.access === "private",
          };
          return visible[name as keyof typeof visible] ? (
            <span key={i} className={className}>
              {render(el, scope)}
            </span>
          ) : null;
        }
        case "ls-groups":
          return groups.length ? (
            groups.map((g, index) => (
              <section
                key={g.cat.id}
                id={"group-" + g.cat.id}
                data-pinned={g.cat.id === 0}
                data-collapsed={g.hidden}
                data-empty={!g.items.length}
                className={"ls-group " + className}
              >
                {render(el, { group: g, index, total: groups.length })}
              </section>
            ))
          ) : <Fragment key={i}>{empty()}</Fragment>;
        case "ls-category":
          if (theme.components.category && c)
            return <div key={i} {...contextMenuProps((e) => menu(e, c))}>
              {render(theme.components.category, { ...scope, slotClass: className })}
            </div>;
          return c && group ? (
            <div key={i} {...contextMenuProps((e) => menu(e, c))}>
              <button className={className} aria-expanded={!group.hidden} onClick={() => props.toggle(c)}>
                {el.textContent ? render(el, scope) : c.name}
              </button>
              <button className="ls-group-menu" aria-label={"管理" + c.name} onClick={(e) => menu(e, c)}>
                ···
              </button>
            </div>
          ) : null;
        case "ls-bookmark": {
          if (!group || !c || group.hidden) return null;
          if (!group.items.length && theme.apiVersion >= 2) {
            const emptyGroup = theme.components["states/empty-group"];
            return <Fragment key={i}>{emptyGroup ? render(emptyGroup, scope) :
              <button className="ls-empty-action" onClick={() => props.command("add-bookmark", c)?.run()}>添加书签</button>}
            </Fragment>;
          }
          const cards = group.items.map((item, index) => {
            const show = (e: MouseEvent) => menu(e, c, item);
            const card = theme.components.bookmark;
            if (card) {
              const draw = (grip?: RenderScope["grip"]) =>
                render(card, { group, book: item, grip, slotClass: className, index, total: group.items.length });
              return group.draggable ?
                <SortableCard item={item} key={item.id} onMenu={show} renderCard={draw} /> :
                <article key={item.id} {...contextMenuProps(show)}>{draw()}</article>;
            }
            const content = (
              <>
                <button
                  className={"ls-open " + className}
                  aria-label={item.name}
                  onClick={() => props.openBook(item)}
                >
                  {render(el, { group, book: item, index, total: group.items.length })}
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
              <article key={item.id} {...contextMenuProps(show)}>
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
        case "video":
        case "audio":
          return (
            <ThemeMedia key={i} tag={tag} assets={theme.assets} attributes={attributes!} className={className}>
              {render(el, scope)}
            </ThemeMedia>
          );
        case "img":
        case "wbr":
        case "br":
        case "hr":
          return createElement(tag, { key: i, className, ...attributes });
        default:
          if (theme.apiVersion === 3 && typeof attributes?.["data-theme-id"] === "string")
            return <ScriptTarget key={i} view={view} id={attributes["data-theme-id"]} tag={tag}
              action={(id, trusted) => controller.current?.action(id, trusted)}
              attributes={attributes} className={className}>{render(el, scope)}</ScriptTarget>;
          return createElement(tag, { key: i, className, ...attributes }, render(el, scope));
      }
    });
  }

  // Only this constant shell enters srcDoc. Theme nodes and CSS are mounted as DOM and text.
  const shell = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data: ${location.origin}/logos/ ${location.origin}/icon.svg ${location.origin}/api/logo; font-src data:; media-src blob:; base-uri 'none'; form-action 'none'"></head><body></body></html>`;
  return (
    <>
      {hasLayers && <div ref={layers} className="themeLayers" aria-hidden="true" hidden={!ready} />}
      <iframe
        className="themeFrame"
        style={!body ? { backgroundColor: theme.background } :
          hasBackground ? { backgroundColor: "transparent", colorScheme: "normal" } : undefined}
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
            data-canvas-background={hasBackground || undefined}
            data-dark={props.dark}
            data-layout={actions.layout}
            data-sidebar={actions.sidebar}
            data-filter={typeof actions.filter === "number" ? "category" : actions.filter}
            data-sort={actions.sort}
            data-searching={!!query}
            data-pending={pending}
            aria-busy={pending}
            data-tokens={props.variables ? "true" : undefined}
            style={{ "--accent": props.accent, ...props.variables } as React.CSSProperties}
            data-admin={theme.apiVersion >= 2 ? admin : undefined}
            data-preview={theme.apiVersion >= 2 ? props.preview : undefined}
            {...contextMenuProps((e) => menu(e))}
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
            {pending && theme.components["states/loading"] && (
              <div className="ls-loading" role="status">{render(theme.components["states/loading"])}</div>
            )}
            {props.controls?.(renderComponent)}
          </div>,
          body,
        )}
    </>
  );
}
