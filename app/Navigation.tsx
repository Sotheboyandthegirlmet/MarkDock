"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpDown,
  BookOpen,
  Bookmark as BookmarkIcon,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  CodeXml,
  Ellipsis,
  Folder,
  Globe,
  LayoutGrid,
  List,
  LockKeyhole,
  Copy,
  ExternalLink,
  Pin,
  PinOff,
  FolderPlus,
  ArrowUpToLine,
  Monitor,
  Moon,
  PanelLeft,
  PanelTop,
  Pencil,
  Plus,
  Search,
  Settings2,
  Shapes,
  Sparkles,
  Star,
  Sun,
  Trash2,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import { access, maxLogoSize, symbols, type Board, type Bookmark, type Category, type Site } from "./model";
import { activeIconWatches, maxIconPolls, mergeIcons, watchSavedIcon, type IconWatch } from "./iconWatch";
import Dock from "./Dock";
import { ContextMenu, contextMenuProps, type Menu, type MenuItem } from "./ContextMenu";
import type { RenderComponent } from "./themes/ThemePage";
import { arrange } from "./themes/HostLayout";
import type { Layout } from "./themes/layouts";
import ThemePage from "./themes/ThemePage";
import { resolveTokens } from "./themes/tokens";
import { ThemeLibrary } from "./themes/ThemeLibrary";
import { ThemeTools } from "./themes/ThemeTools";
import { readPreference, useTheme } from "./themes/useTheme";
import SortList, { SortArea, SortableCard } from "./SortList";

const icons = {
  工具: Wrench,
  智能: Sparkles,
  开发: CodeXml,
  设计: Shapes,
  影音: Clapperboard,
  阅读: BookOpen,
  网络: Globe,
  设备: Monitor,
  文件: Folder,
};
const colors = [
  "#5875ec",
  "#9560da",
  "#10a383",
  "#df739a",
  "#ed8943",
  "#408bd4",
  "#168fb6",
  "#64748b",
  "#9c875b",
];
const accents = ["#6558df", "#2774d9", "#098574", "#bb4b80", "#c46321"];
const pinned: Category = { id: 0, name: "置顶书签", symbol: "文件" };
const sorts = { default: "自定义排序", name: "按名称排序", latest: "最新添加" };
const templates = { grid: "卡片", list: "紧凑列表" };
const defaults = { classic: false, layout: "grid", accent: accents[0], dark: false, descriptions: true };
type Filter = "all" | "starred" | number;
type Modal = {
  type:
    | "login"
    | "logout"
    | "settings"
    | "site"
    | "category"
    | "bookmark"
    | "unlock"
    | "deleteCategory"
    | "deleteBookmark"
    | "sort"
    | "copy";
  cat?: Category;
  book?: Bookmark;
  edit?: boolean;
};
const titles = {
  login: "管理员登录",
  logout: "退出登录",
  settings: "外观设置",
  site: "站点设置",
  category: "新建分类",
  bookmark: "添加书签",
  unlock: "解锁书签",
  deleteCategory: "删除分类",
  deleteBookmark: "删除书签",
  sort: "调整顺序",
  copy: "复制链接",
};

function onBackdrop(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientX < rect.left || event.clientX >= rect.right ||
    event.clientY < rect.top || event.clientY >= rect.bottom;
}

function SymbolIcon({ symbol }: { symbol: Category["symbol"] }) {
  const Icon = icons[symbol];
  return (
    <span className="symbol" style={{ color: colors[symbols.indexOf(symbol)] }}>
      <Icon size={17} />
    </span>
  );
}
function Favicon({ item }: { item: Bookmark }) {
  const [failed, setFailed] = useState(false);
  if (!item.url)
    return (
      <span className="initial">
        <LockKeyhole size={18} />
      </span>
    );
  return item.icon && !failed ? (
    <img className="favicon" alt="" src={item.icon} onError={() => setFailed(true)} />
  ) : (
    <span className="initial">{item.name[0]?.toUpperCase()}</span>
  );
}

const defaultBookmarkLayout: Layout = [
  { kind: "slot", name: "header" },
  { kind: "slot", name: "name" },
  { kind: "slot", name: "url" },
  { kind: "slot", name: "description" },
  { kind: "row", children: [{ kind: "slot", name: "category" }, { kind: "slot", name: "access" }] },
  { kind: "slot", name: "password" },
  { kind: "slot", name: "actions" },
];

type FormLayout = { layout?: Layout; header: React.ReactNode; actions: React.ReactNode };

function SiteFields({ site, layout, header, actions }: { site: Site } & FormLayout) {
  const [name, setName] = useState(site.name);
  const [preview, setPreview] = useState("");
  const [reset, setReset] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return arrange(layout, {
    header,
    hint: (
      <p className="siteHint">保存后，所有访客都能看到这些信息。</p>
    ),
    logo: (
      <div className="logoEditor">
        <img src={preview || (reset ? "/icon.svg" : site.logo)} width="56" height="56" alt="站点 Logo 预览" />
        <div>
          <div className="logoActions">
            <button type="button" onClick={() => file.current?.click()}>
              上传 Logo
            </button>
            <button
              type="button"
              onClick={() => {
                if (file.current) file.current.value = "";
                setPreview("");
                setReset(true);
              }}
            >
              恢复默认
            </button>
          </div>
          <small>PNG、JPEG 或 WebP，最大 1 MiB。同步用作标签页图标。</small>
        </div>
        <input
          hidden
          type="file"
          name="logo"
          ref={file}
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const image = e.currentTarget.files?.[0];
            setPreview(image ? URL.createObjectURL(image) : "");
            if (image) setReset(false);
          }}
        />
        {reset && <input type="hidden" name="resetLogo" value="1" />}
      </div>
    ),
    name: (
      <label>
        站点名称
        <input name="name" maxLength={32} required value={name} onChange={(e) => setName(e.target.value)} />
      </label>
    ),
    title: (
      <label>
        浏览器标题
        <input
          name="title"
          maxLength={80}
          defaultValue={site.title}
          placeholder={(name.trim() || "MarkDock") + " · 我的书签"}
        />
        <small>留空时自动跟随站点名称</small>
      </label>
    ),
    description: (
      <label>
        站点描述
        <input
          name="description"
          maxLength={160}
          defaultValue={site.description}
          placeholder="可选，用于网页描述"
        />
      </label>
    ),
    actions,
  });
}

function PreviewBar({ fields, layout, issue }: { fields: Record<string, React.ReactNode>; layout?: Layout; issue: string }) {
  const [bottom, setBottom] = useState(false);
  const label = bottom ? "将预览条移到顶部" : "将预览条移到底部";
  return (
    <div className="previewBar" data-bottom={bottom}>
      {arrange(layout, {
        move: (
          <button className="icon" aria-label={label} title={label} onClick={() => setBottom(!bottom)}>
            <ArrowUpDown size={15} />
          </button>
        ),
        ...fields,
      })}
      {issue && <p role="alert">{issue}</p>}
    </div>
  );
}

export default function Navigation({ initial }: { initial: Board }) {
  const [data, setData] = useState(initial);
  const { admin, categories, bookmarks, site } = data;
  const themes = useTheme(admin);
  const { theme } = themes;
  const frame = useRef<HTMLIFrameElement>(null);
  const top = () => (frame.current?.contentWindow ?? window).scrollTo({ top: 0 });
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<number[]>([]);
  const [sidebar, setSidebar] = useState(false);
  const [prefs, setPrefs] = useState(defaults);
  const system = !!theme?.systemCSS;
  const variables = useMemo(() => resolveTokens(theme?.tokens, prefs.dark, prefs.accent, system),
    [theme?.tokens, prefs.dark, prefs.accent, system]);
  const [modal, setModal] = useState<Modal | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [iconWatch, setIconWatch] = useState<IconWatch>({});
  const [visibility, setVisibility] = useState("public");
  const [sort, setSort] = useState("default");
  const [menu, setMenu] = useState<Menu | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(closeMenu, [theme, closeMenu]);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 1800);
    return () => clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    const active = activeIconWatches(iconWatch, bookmarks);
    const watched = Object.keys(iconWatch).length;
    const pendingIds = Object.keys(active);
    if (!pendingIds.length) {
      if (watched) setIconWatch({});
      return;
    }
    // Drop watches whose bookmark was deleted, edited or already filled.
    if (pendingIds.length !== watched) {
      setIconWatch(active);
      return;
    }
    const ids = pendingIds.join(",");
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let polls = 0;
    async function poll() {
      polls++;
      try {
        const res = await fetch("/api/icons?ids=" + ids, { cache: "no-store" });
        if (res.ok) {
          const { icons } = (await res.json()) as { icons?: Record<string, string> };
          if (!stopped && icons) {
            setData((previous) => {
              const merged = mergeIcons(previous.bookmarks, icons, iconWatch);
              return merged ? { ...previous, bookmarks: merged } : previous;
            });
          }
        }
      } catch {
        /* Keep retrying until the poll limit; failures fall back to the initial. */
      }
      if (stopped) return;
      if (polls < maxIconPolls) timer = setTimeout(poll, 500);
      else setIconWatch({});
    }
    timer = setTimeout(poll, 300);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [iconWatch, bookmarks]);
  function showMenu(e: React.MouseEvent, options: Partial<Menu> = {}) {
    if (e.shiftKey || (e.target as Element).closest("input,select,textarea")) return;
    e.preventDefault();
    e.stopPropagation();
    if (pending) return;
    const trigger = e.currentTarget as HTMLElement;
    const r = trigger.getBoundingClientRect();
    const pointer = e.type === "pointerdown" || (e.type === "contextmenu" && (e.clientX || e.clientY));
    const anchor = trigger.matches("button") ? trigger : (trigger.querySelector<HTMLElement>("button,a") ?? trigger);
    // A secondary press can be followed by contextmenu for the same target.
    if (e.type === "contextmenu" && menu?.trigger === anchor && menu.x === e.clientX && menu.y === e.clientY) return;
    setMenu({
      trigger: anchor,
      x: pointer ? e.clientX : r.left,
      y: pointer ? e.clientY : r.bottom + 4,
      ...options,
    });
  }
  function groupItems(c: Category) {
    return bookmarks.filter((b) => (c.id === 0 ? b.pin !== null : b.pin === null && b.category === c.id));
  }
  function reorder(c: Category, visible: number[]) {
    const ids = new Set(visible);
    let i = 0;
    const order = groupItems(c).map((b) => (ids.has(b.id) ? visible[i++] : b.id));
    void send("sort", { category: c.id, order });
  }
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);
  const { book, cat, type } = modal || {};
  const selected = categories.find((c) => c.id === filter);
  const title = filter === "starred" ? "星标书签" : (selected?.name ?? "全部书签");
  const matches = bookmarks.filter((b) => {
    if ((filter === "starred" && !b.starred) || (selected && b.category !== selected.id)) return false;
    return [b.name, b.description, b.url].some((s) => s?.toLowerCase().includes(query.trim().toLowerCase()));
  });
  if (sort === "name") matches.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  if (sort === "latest") matches.sort((a, b) => b.id - a.id);

  useLayoutEffect(() => {
    try {
      const saved = readPreference("markdock");
      if (saved) setPrefs({ ...defaults, ...JSON.parse(saved) });
    } catch {
      /* Keep defaults when browser storage is disabled. */
    }
    delete document.documentElement.dataset.startDark;
  }, []);
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !dialog.current?.open) {
        event.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
      if (event.key === "Escape" && !dialog.current?.open) setSidebar(false);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useLayoutEffect(() => {
    const node = dialog.current!;
    backdropDown.current = false;
    if (modal) node.showModal();
    else {
      node.close();
      node.inert = false;
      node.style.removeProperty("--dismiss-duration");
    }
  }, [modal]);
  function customize(change: Partial<typeof prefs>) {
    const value = { ...prefs, ...change };
    setPrefs(value);
    try {
      localStorage.setItem("markdock", JSON.stringify(value));
    } catch {
      /* Session only. */
    }
  }
  function choose(next: Filter) {
    setFilter(next);
    setQuery("");
    setCollapsed([]);
    if (window.matchMedia("(max-width: 760px)").matches) setSidebar(false);
  }
  function jump(c: Category) {
    // A fully pinned category has no separate section in the all-bookmarks view.
    const onlyPins = c.id !== 0 && bookmarks.some((b) => b.category === c.id) && !groupItems(c).length;
    const target = onlyPins ? 0 : c.id;
    setFilter(onlyPins ? c.id : "all");
    setQuery("");
    setCollapsed((previous) => previous.filter((id) => id !== target));
    requestAnimationFrame(() => {
      const section = (frame.current?.contentDocument ?? document).getElementById("group-" + target);
      section?.querySelector("button")?.focus({ preventScroll: true });
      section?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    });
  }
  function open(next: Modal | null) {
    setError("");
    setVisibility(next?.book?.access ?? "public");
    setModal(next);
  }
  function dismiss() {
    const node = dialog.current;
    if (pending || !node || node.inert) return;
    const entry = node.getAnimations?.().find((animation) =>
      animation instanceof CSSAnimation && animation.animationName.startsWith("md-enter"));
    if (!entry || !entry.currentTime) return open(null);
    // Keep the native modal in the top layer until the exit finishes. Never delay
    // submitting a form, switching panels or changing themes.
    // ::backdrop is a separate top-layer box. Fade it for the remaining
    // duration even when dismissing halfway through the entrance.
    node.style.setProperty("--dismiss-duration", Number(entry.currentTime) + "ms");
    node.inert = true;
    entry.reverse();
    const finish = () => open(null);
    entry.finished.then(finish, finish);
  }
  function manage(next: Modal) {
    open(admin ? next : { type: "login" });
  }
  async function send(action: string, values: Record<string, unknown> = {}, upload?: FormData) {
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api", {
        method: "POST",
        headers: upload
          ? { "X-Navigation": "1" }
          : { "Content-Type": "application/json", "X-Navigation": "1" },
        body: upload ?? JSON.stringify({ action, ...values }),
      });
      const result = await res.json();
      if (!res.ok) {
        if (res.status === 401) location.reload();
        throw new Error(result.error || "操作失败");
      }
      if (action === "unlock" && book) {
        if (modal?.edit) return open({ type: "bookmark", book: { ...book, ...result } });
        location.assign(result.url);
      } else {
        setData(result);
        if (action === "site") setNotice("站点设置已保存");
        if (action === "logout" || action === "deleteCategory" || (action === "category" && !cat))
          choose("all");
        if (action === "sort") {
          setSort("default");
          setNotice("顺序已保存");
        }
        if (action === "pin") {
          const item = result.bookmarks.find((b: Bookmark) => b.id === values.id);
          if (item) {
            const target = item.pin === null ? item.category : 0;
            setCollapsed((prev) => prev.filter((id) => id !== target));
            setNotice(item.pin === null ? "已放回原分类" : "已置顶到首页");
            if (item.pin !== null) top();
          }
        }
        if (action === "bookmark") {
          const savedId =
            typeof result.savedBookmarkId === "number" ? result.savedBookmarkId : values.id;
          const saved = result.bookmarks.find((b: Bookmark) => b.id === savedId) as
            | Bookmark
            | undefined;
          if (saved) {
            const nextWatch = watchSavedIcon(saved);
            setIconWatch((previous) => {
              if (nextWatch) return { ...previous, [saved.id]: nextWatch };
              if (!(saved.id in previous)) return previous;
              const next = { ...previous };
              delete next[saved.id];
              return next;
            });
          }
          setQuery("");
          setCollapsed([]);
          if (filter !== "all" && filter !== values.category) choose(Number(values.category));
        }
      }
      open(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "连接失败，请重试");
    } finally {
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!type || pending || type === "copy" || type === "settings") return;
    const form = new FormData(event.currentTarget);
    if (type === "site") {
      const file = form.get("logo");
      if (file instanceof File && file.size > maxLogoSize) return setError("Logo 不能超过 1 MiB");
      void send(type, {}, form);
      return;
    }
    const values: Record<string, unknown> = Object.fromEntries(form);
    if (type === "bookmark") values.category = Number(values.category);
    if (type === "sort") {
      values.order = JSON.parse(String(values.order));
      values.category = cat?.id;
    } else values.id = book?.id ?? (type === "bookmark" ? undefined : cat?.id);
    void send(type, values);
  }
  function nav(value: Filter, label: string, count: number, icon: React.ReactNode) {
    return (
      <button
        className={"navItem" + (filter === value ? " active" : "")}
        aria-current={filter === value ? "page" : undefined}
        onClick={() => choose(value)}
      >
        {icon}
        <span className="truncate">{label}</span>
        <small>{count}</small>
      </button>
    );
  }
  const add = (category?: Category) =>
    manage(categories.length ? { type: "bookmark", cat: category } : { type: "category" });
  const editing = (type === "category" && cat) || (type === "bookmark" && book);
  const deleting = type === "deleteBookmark" || type === "deleteCategory";
  const inFrame = !!theme && theme.apiVersion >= 2;
  const layout = type ? theme?.layouts[type] : undefined;
  const header = type && (
    <div className="dialogTitle">
      <h2 id="modalTitle">
        {editing
          ? type === "bookmark"
            ? "编辑书签"
            : "编辑分类"
          : type === "sort"
            ? cat
              ? cat.id === 0
                ? "置顶排序"
                : "书签排序"
              : "分类排序"
            : titles[type]}
      </h2>
      <button
        className="icon"
        type="button"
        disabled={pending}
        aria-label="关闭"
        onClick={dismiss}
      >
        <X size={18} />
      </button>
    </div>
  );
  const footer = (
    <>
      {error && <p role="alert">{error}</p>}
      <div className="buttons">
        {type === "bookmark" && book && (
          <button
            type="button"
            className="danger"
            disabled={pending}
            onClick={() => open({ type: "deleteBookmark", book })}
          >
            <Trash2 size={15} />
            删除
          </button>
        )}
        <button type="button" disabled={pending} onClick={dismiss}>
          取消
        </button>
        <button className={"primary" + (deleting ? " red" : "")} disabled={pending}>
          {pending
            ? "处理中…"
            : deleting
              ? "确认删除"
              : type === "login"
                ? "登录"
                : type === "logout"
                  ? "退出登录"
                  : type === "unlock"
                    ? modal?.edit
                      ? "解锁并编辑"
                      : "解锁并打开"
                    : "保存"}
        </button>
      </div>
    </>
  );
  const orderedGroups = new Map<number, Bookmark[]>();
  function menuItems(m: Pick<Menu, "book" | "cat" | "kind">): (MenuItem | null)[] {
    const b = m.book,
      c = m.cat;
    const option = (
      action: string,
      icon: React.ReactNode,
      label: string,
      run: () => void,
      active?: boolean,
    ): MenuItem => ({ action, icon, label, run, active, danger: action === "delete" });
    const login = option("login", <UserRound />, "管理员登录", () => open({ type: "login" }));
    const addBook = option("add-bookmark", <Plus />, "添加书签", () => add(c?.id ? c : selected));
    const newCategory = option("add-category", <FolderPlus />, "新建分类", () => manage({ type: "category" }));
    const categoriesSort = option("sort-categories", <ArrowUpDown />, "分类排序", () => manage({ type: "sort" }));
    const sortGroup = option("sort-bookmarks", <ArrowUpDown />, c?.id === 0 ? "置顶排序" : "书签排序", () =>
      manage({ type: "sort", cat: c }),
    );
    const settings = option("settings", <Settings2 />, "外观设置", () => open({ type: "settings" }));
    if (m.kind === "categories") {
      const groups = bookmarks.some((b) => b.pin !== null) ? [pinned, ...categories] : categories;
      if (!groups.length) return [admin ? newCategory : login];
      return groups.map((group) => ({
        ...option("jump", group.id === 0 ? <Pin /> : <SymbolIcon symbol={group.symbol} />, group.name, () => jump(group)),
        count: bookmarks.filter((b) => group.id === 0 ? b.pin !== null : b.category === group.id).length,
      }));
    }
    if (m.kind === "sort") {
      const choices: (MenuItem | null)[] = Object.entries(sorts).map(([key, label]) =>
        option(
          "sort-" + key,
          sort === key ? <Check /> : <span className="spacer" />,
          label,
          () => setSort(key),
          sort === key,
        ),
      );
      if (admin) {
        choices.push(null, categoriesSort);
        if (bookmarks.some((b) => b.pin !== null))
          choices.push(option("sort-pinned", <Pin />, "置顶排序", () => open({ type: "sort", cat: pinned })));
      }
      return choices;
    }
    if (m.kind === "add") return [addBook, newCategory];
    if (b && c) {
      const ordered = orderedGroups.get(c.id) ?? groupItems(c);
      orderedGroups.set(c.id, ordered);
      const items: (MenuItem | null)[] = [
        option("open", <ExternalLink />, b.url ? "新标签页打开" : "输入密码打开", () =>
          b.url ? window.open(b.url, "_blank", "noopener,noreferrer") : open({ type: "unlock", book: b }),
        ),
      ];
      if (b.url) {
        items.push(option("copy", <Copy />, "复制链接", async () => {
          try {
            await navigator.clipboard.writeText(b.url!);
            setNotice("已复制链接");
          } catch {
            open({ type: "copy", book: b });
          }
        }));
      }
      if (!admin) return [...items, null, login];
      items.push(null, option(
        "pin",
        b.pin === null ? <Pin /> : <PinOff />,
        b.pin === null ? "置顶到首页" : "取消置顶",
        () => send("pin", { id: b.id }),
        b.pin !== null,
      ));
      if (ordered[0]?.id !== b.id)
        items.push(option("move-first", <ArrowUpToLine />, "移到本组首位", () =>
          reorder(c, [b.id, ...ordered.filter((x) => x.id !== b.id).map((x) => x.id)]),
        ));
      return [
        ...items,
        sortGroup,
        option("star", <Star />, b.starred ? "取消星标" : "添加星标", () => send("star", { id: b.id }), !!b.starred),
        null,
        option("edit", <Pencil />, "编辑书签", () =>
          open({ type: b.url ? "bookmark" : "unlock", book: b, edit: true }),
        ),
        option("delete", <Trash2 />, "删除书签", () => open({ type: "deleteBookmark", book: b })),
      ];
    }
    if (c) {
      const fold = option("toggle-category", <ChevronDown />, collapsed.includes(c.id) ? "展开分组" : "折叠分组", () => toggle(c));
      if (!admin) return [fold, login];
      if (c.id === 0) return [fold, sortGroup];
      return [
        fold, sortGroup, addBook, categoriesSort, null,
        option("edit", <Pencil />, "编辑分类", () => open({ type: "category", cat: c })),
        option("delete", <Trash2 />, "删除分类", () => open({ type: "deleteCategory", cat: c })),
      ];
    }
    const mode = option("toggle-dark", prefs.dark ? <Sun /> : <Moon />, prefs.dark ? "浅色模式" : "深色模式",
      () => customize({ dark: !prefs.dark }), prefs.dark);
    if (!admin) return [addBook, newCategory, null, settings, mode, login];
    const siteSettings = option("site", <Globe />, "站点设置", () => open({ type: "site" }));
    return [addBook, newCategory, categoriesSort, null, settings, siteSettings, mode];
  }
  function toggle(c: Category) {
    setQuery("");
    setCollapsed(collapsed.includes(c.id) ? collapsed.filter((id) => id !== c.id) : [...collapsed, c.id]);
  }
  const groups = [pinned, ...categories].flatMap((c) => {
    const isPinned = c.id === 0;
    const items = matches.filter((b) => (isPinned ? b.pin !== null : b.pin === null && b.category === c.id));
    if (isPinned) items.sort((a, b) => a.pin! - b.pin!);
    if (
      !items.length &&
      (isPinned ||
        !admin ||
        query ||
        filter === "starred" ||
        (selected && selected.id !== c.id) ||
        (!selected && bookmarks.some((b) => b.category === c.id)))
    )
      return [];
    const hidden = !query && collapsed.includes(c.id);
    const draggable = admin && !pending && items.length > 1 && (sort === "default" || isPinned);
    return [{ cat: c, items, hidden, draggable }];
  });
  function runAction(name: string, e: React.MouseEvent) {
    switch (name) {
      case "all":
      case "starred":
        choose(name);
        top();
        break;
      case "search":
        search.current?.focus();
        search.current?.select();
        break;
      case "toggle-dark":
        customize({ dark: !prefs.dark });
        break;
      case "clear":
        setQuery("");
        search.current?.focus();
        break;
      case "sidebar":
        setSidebar(!sidebar);
        break;
      case "site":
        manage({ type: "site" });
        break;
      case "sort-default":
      case "sort-name":
      case "sort-latest":
        setSort(name.slice(5));
        break;
      case "sort-categories":
        manage({ type: "sort" });
        break;
      case "sort-pinned":
        manage({ type: "sort", cat: pinned });
        break;
      case "layout":
        customize({ layout: prefs.layout === "grid" ? "list" : "grid" });
        break;
      case "add":
      case "sort":
      case "categories":
        showMenu(e, { kind: name });
        break;
      case "settings":
        open({ type: "settings" });
        break;
      case "login":
        open({ type: admin ? "logout" : "login" });
        break;
      case "add-bookmark":
        add(selected);
        break;
      case "add-category":
        manage({ type: "category" });
        break;
    }
  }
  const actions = {
    run: runAction, filter, sort, admin, sidebar, layout: prefs.layout, dark: prefs.dark, menu: menu?.kind,
    sortLabel: sorts[sort as keyof typeof sorts],
  };
  const controls = (render?: RenderComponent) => (
    <>
      {(!theme || theme.dock) && (
        <Dock
          actions={actions}
          layout={theme ? undefined : prefs.layout}
          dockClass={inFrame ? theme.dockClass : undefined}
          content={render?.("dock")}
        />
      )}
      {notice && (
        <div className={inFrame ? "ls-toast" : "toast"} role="status">
          {render?.("toast", { message: notice }) ?? <><Check size={15} />{notice}</>}
        </div>
      )}
      {menu && (
        <ContextMenu menu={menu} items={menuItems(menu)} close={closeMenu} themed={inFrame} render={render} />
      )}
    </>
  );
  const views = () =>
    Object.entries(templates).map(([key, label]) => {
      const Icon = key === "grid" ? LayoutGrid : List;
      return (
        <button
          key={key}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={prefs.layout === key}
          onClick={() => customize({ layout: key })}
        >
          <Icon size={16} />
          {label}
        </button>
      );
    });
  return (
    <div
      className={
        "app" + (theme ? " minimal themed" : prefs.classic ? (sidebar ? " toggled" : "") : " minimal")
      }
      data-dark={prefs.dark}
      data-chrome={theme?.pixelChrome ? "pixel" : undefined}
      data-tokens={variables ? "true" : undefined}
      id={system ? "md-system" : undefined}
      style={{ "--accent": prefs.accent, ...variables } as React.CSSProperties}
    >
      {system && <style>{theme.systemCSS}</style>}
      <title>{site.title || site.name + " · 我的书签"}</title>
      <meta name="description" content={site.description} />
      <link rel="icon" href={site.logo} />
      {theme ? (
        <>
          <ThemePage
            theme={theme}
            scriptsEnabled={themes.script.running}
            diagnostics={themes.script.diagnostics}
            settings={themes.settings.values}
            reportScript={themes.script.report}
            startupKey={themes.startupKey}
            site={site}
            frame={frame}
            groups={groups}
            categories={categories}
            bookmarks={bookmarks}
            title={title}
            matches={matches.length}
            pending={pending || themes.busy}
            choose={choose}
            jump={jump}
            symbol={(c) => c.id === 0 ? <Pin /> : <SymbolIcon symbol={c.symbol} />}
            command={(name, cat, book) => menuItems({ cat, book }).find((item) => item?.action === name) ?? undefined}
            admin={admin}
            dark={prefs.dark}
            accent={prefs.accent}
            variables={variables}
            descriptions={prefs.descriptions}
            search={search}
            query={query}
            setQuery={setQuery}
            actions={actions}
            controls={inFrame ? controls : null}
            preview={themes.preview}
            menu={(e, cat, book) => showMenu(e, { cat, book })}
            toggle={toggle}
            reorder={reorder}
            favicon={(item) => <Favicon key={item.icon} item={item} />}
            openBook={(item) =>
              item.url
                ? window.open(item.url, "_blank", "noopener,noreferrer")
                : open({ type: "unlock", book: item })
            }
          />
          {themes.preview ? (
            <PreviewBar issue={themes.issue} layout={theme.layouts.preview} fields={{
              name: (
                <strong className="truncate">{theme.name}{theme.script && !themes.script.running ? " · 脚本已停用" : ""}</strong>
              ),
              cancel: (
                <button disabled={themes.busy} onClick={themes.cancel}>取消预览</button>
              ),
              apply: (
                <button className="primary" disabled={themes.busy} onClick={() => themes.apply()}>
                  {themes.busy ? "正在保存…" : "应用主题"}
                </button>
              ),
            }} />
          ) : !theme.dock ? (
            <button
              className="themeExit"
              aria-label="系统外观设置"
              title="系统外观设置"
              onClick={() => open({ type: "settings" })}
            >
              <Settings2 size={18} />
            </button>
          ) : null}
          {!modal && (error || themes.scriptWarning) && (
            <div className="toast" role="alert">
              {arrange(theme.layouts.error, { message: <span>{error || themes.scriptWarning}</span> })}
            </div>
          )}
        </>
      ) : (
        <>
          {prefs.classic && sidebar && (
            <button className="shade" aria-label="关闭侧栏" onClick={() => setSidebar(false)} />
          )}
          {prefs.classic && (
            <aside>
              <div className="brand">
                <img src={site.logo} alt="" width="29" height="29" />
                <span className="truncate" title={site.name}>
                  {site.name}
                </span>
                <button className="icon closeSide" aria-label="收起侧栏" onClick={() => setSidebar(!sidebar)}>
                  <PanelLeft size={17} />
                </button>
              </div>
              <nav>
                {nav("all", "全部书签", bookmarks.length, <BookmarkIcon size={17} />)}
                {nav("starred", "星标书签", bookmarks.filter((b) => b.starred).length, <Star size={17} />)}
                <div className="sectionLabel">分类目录</div>
                {categories.map((c) => (
                  <div
                    className="categoryNav"
                    key={c.id}
                    {...contextMenuProps((e) => showMenu(e, { cat: c }))}
                  >
                    {nav(
                      c.id,
                      c.name,
                      bookmarks.filter((b) => b.category === c.id).length,
                      <SymbolIcon symbol={c.symbol} />,
                    )}
                  </div>
                ))}
              </nav>
              <svg className="waves" viewBox="0 0 240 196" aria-hidden="true">
                {Array.from({ length: 24 }, (_, i) => (
                  <path
                    key={i}
                    fill="none"
                    stroke="currentColor"
                    d={`M-10 ${30 + i * 6} C 98 ${210 - i * 3} 150 ${i * 8 - 100} 250 ${65 + i * 5}`}
                  />
                ))}
              </svg>
            </aside>
          )}
          <main {...contextMenuProps((e) => showMenu(e))}>
            <div className="content">
              <div className="heading">
                {prefs.classic ? (
                  <button
                    className="icon openSide"
                    aria-label="展开侧栏"
                    onClick={() => setSidebar(!sidebar)}
                  >
                    <PanelLeft size={18} />
                  </button>
                ) : (
                  <img src={site.logo} alt="" width="32" height="32" />
                )}
                <h1 className="truncate">{!prefs.classic && filter === "all" ? site.name : title}</h1>
                <span className="total">{matches.length}</span>
                <label className="search">
                  <Search size={17} />
                  <input
                    ref={search}
                    placeholder="搜索书签..."
                    aria-label="搜索书签"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setQuery("");
                    }}
                  />
                  {query ? (
                    <button className="icon" aria-label="清空搜索" onClick={() => setQuery("")}>
                      <X size={15} />
                    </button>
                  ) : (
                    <kbd>Ctrl K</kbd>
                  )}
                </label>
              </div>
              {!modal && error && <p role="alert">{error}</p>}
              {groups.map(({ cat: c, items, hidden, draggable }) => {
                const isPinned = c.id === 0;
                const cards = (
                  <div className={"cards " + prefs.layout}>
                    {items.map((b) => {
                      const menuForBook = (e: React.MouseEvent) => showMenu(e, { book: b, cat: c });
                      const content = (
                        <>
                          <a
                            href={b.url || "#"}
                            target={b.url ? "_blank" : undefined}
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              if (!b.url) {
                                e.preventDefault();
                                open({ type: "unlock", book: b });
                              }
                            }}
                          >
                            <Favicon key={b.icon} item={b} />
                            <div className="details">
                              <strong>
                                <span className="truncate">{b.name}</span>
                                {b.access === "private" && <LockKeyhole size={13} aria-label="私有" />}
                                {!!b.starred && (
                                  <Star className="marked" size={12} fill="currentColor" aria-label="星标" />
                                )}
                              </strong>
                              {prefs.descriptions && (
                                <div className="description truncate">
                                  {b.url ? b.description || new URL(b.url).host : "需要密码访问"}
                                </div>
                              )}
                            </div>
                          </a>
                          <button
                            className="icon more"
                            aria-haspopup="menu"
                            aria-label={"书签操作 " + b.name}
                            onClick={menuForBook}
                          >
                            <Ellipsis size={16} />
                          </button>
                        </>
                      );
                      return draggable ? (
                        <SortableCard key={b.id} item={b} onMenu={menuForBook}>
                          {content}
                        </SortableCard>
                      ) : (
                        <article key={b.id} {...contextMenuProps(menuForBook)}>
                          {content}
                        </article>
                      );
                    })}
                    {!items.length && (
                      <button className="emptyCard" onClick={() => add(c)}>
                        <Plus size={16} />
                        添加书签
                      </button>
                    )}
                  </div>
                );
                return (
                  <section key={c.id} id={"group-" + c.id} className={isPinned ? "pinned" : ""}>
                    <div className="group" {...contextMenuProps((e) => showMenu(e, { cat: c }))}>
                      <button className="groupTitle" aria-expanded={!hidden} onClick={() => toggle(c)}>
                        {isPinned ? (
                          <span className="symbol">
                            <Pin size={16} />
                          </span>
                        ) : (
                          <SymbolIcon symbol={c.symbol} />
                        )}
                        <span className="truncate">{c.name}</span>
                        <small>{items.length}</small>
                        {hidden ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                      </button>
                      <button
                        className="icon"
                        aria-label={"管理" + c.name}
                        aria-haspopup="menu"
                        onClick={(e) => showMenu(e, { cat: c })}
                      >
                        <Ellipsis size={17} />
                      </button>
                    </div>
                    {!hidden &&
                      (draggable ? (
                        <SortArea ids={items.map((b) => b.id)} move={(order) => reorder(c, order)}>
                          {cards}
                        </SortArea>
                      ) : (
                        cards
                      ))}
                  </section>
                );
              })}
              {!matches.length && (!admin || !categories.length || filter === "starred" || query) && (
                <div className="empty">
                  <BookmarkIcon />
                  {query ? "没有找到相关书签" : filter === "starred" ? "暂无星标书签" : "暂无书签"}
                  {!query && filter === "all" && (
                    <button className="primary" onClick={() => manage({ type: "category" })}>
                      新建分类
                    </button>
                  )}
                </div>
              )}
            </div>
          </main>
        </>
      )}
      {!inFrame && controls()}
      <dialog
        ref={dialog}
        closedby="closerequest"
        data-modal={type}
        data-protected={deleting || type === "login" || type === "unlock" || type === "logout" || undefined}
        aria-labelledby="modalTitle"
        onCancel={(e) => {
          e.preventDefault();
          dismiss();
        }}
        onPointerDown={(e) => {
          backdropDown.current = onBackdrop(e);
          if (backdropDown.current) e.preventDefault();
        }}
        onPointerCancel={() => { backdropDown.current = false; }}
        onClick={(e) => {
          if (backdropDown.current && onBackdrop(e)) dismiss();
          backdropDown.current = false;
        }}
      >
        {type && (
          <form onSubmit={submit} key={type}>
            {type === "settings" ? (
              arrange(layout, {
                header,
                site: (
                  <>
                    {admin && (
                      <button type="button" className="siteEntry" onClick={() => open({ type: "site" })}>
                        <img src={site.logo} width="32" height="32" alt="" />
                        <span>
                          站点设置<small className="truncate">{site.name}</small>
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    )}
                  </>
                ),
                themes: (
                  <>
                    <div className="themeHeading">
                      主题模板
                      <a download href={themes.pixel}>
                        下载像素主题示例
                      </a>
                    </div>
                    <div className="themeChoices">
                      <button
                        type="button"
                        disabled={themes.busy}
                        aria-pressed={!theme}
                        onClick={() => themes.apply(true)}
                      >
                        <span className="linearSample" />
                        Linear
                      </button>
                      <button
                        type="button"
                        disabled={themes.busy}
                        aria-pressed={themes.currentKey === "pixel"}
                        onClick={() => themes.inspect("pixel", () => open(null))}
                      >
                        <span className="pixelSample" />
                        像素背包
                      </button>
                    </div>
                    <ThemeLibrary admin={admin} themes={themes} close={() => open(null)} />
                  </>
                ),
                files: (
                  <>
                    <div className="themeFiles">
                      <label>
                        {themes.busy ? "正在读取…" : admin ? "导入 ZIP 到私有库" : "导入主题 ZIP"}
                        <input
                          aria-label="导入主题 ZIP"
                          type="file"
                          accept=".zip"
                          disabled={themes.busy}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = "";
                            if (file) void themes.inspect(file, () => open(null));
                          }}
                        />
                      </label>
                    </div>
                    <label className="toggle">
                      启用主题脚本
                      <input
                        type="checkbox"
                        checked={themes.script.enabled}
                        onChange={(e) => themes.script.toggle(e.target.checked)}
                      />
                    </label>
                    {theme?.script && !!theme.permissions.length && (
                      <small>脚本权限 · {theme.permissions.map((name) => ({
                        events: "交互与时间", ui: "主题元素与动画", storage: "独立存储", media: "音视频控制",
                        bookmarks: "书签统计", appearance: "外观", canvas: "画布绘图与动画",
                      })[name]).join("、")}</small>
                    )}
                    {theme?.script && <ThemeTools theme={theme} script={themes.script} settings={themes.settings}
                      preview={themes.preview} />}
                    {themes.issue && <p role="alert">{themes.issue}</p>}
                  </>
                ),
                display: (
                  <>
                    {theme ? (
                      <p>当前主题「{theme.name}」自行控制页面布局。切换到 Linear 可恢复系统布局。</p>
                    ) : (
                      <>
                        <label>页面布局</label>
                        <div className="switch wide" role="group" aria-label="页面布局">
                          <button
                            type="button"
                            aria-pressed={!prefs.classic}
                            onClick={() => {
                              setSidebar(false);
                              customize({ classic: false });
                            }}
                          >
                            <PanelTop size={16} />
                            极简 · 无侧栏
                          </button>
                          <button
                            type="button"
                            aria-pressed={prefs.classic}
                            onClick={() => {
                              setSidebar(false);
                              customize({ classic: true });
                            }}
                          >
                            <PanelLeft size={16} />
                            经典 · 侧栏
                          </button>
                        </div>
                        <label>书签展示</label>
                        <div className="switch wide">{views()}</div>
                      </>
                    )}
                  </>
                ),
                colors: (
                  <>
                    <label>
                      主题色
                      {(theme?.tokens?.accent || (prefs.dark && theme?.tokens?.dark?.accent)) && (
                        <small>当前主题为系统控件指定了强调色。下方选择仍会保存。</small>
                      )}
                    </label>
                    <div className="swatches">
                      {accents.map((color, i) => (
                        <button
                          key={color}
                          type="button"
                          aria-label={["紫色", "蓝色", "青色", "玫红", "橙色"][i]}
                          aria-pressed={prefs.accent === color}
                          style={{ backgroundColor: color }}
                          onClick={() => customize({ accent: color })}
                        >
                          {prefs.accent === color && <Check size={17} />}
                        </button>
                      ))}
                    </div>
                  </>
                ),
                descriptions: (
                  <label className="toggle">
                    显示书签描述
                    <input
                      type="checkbox"
                      checked={prefs.descriptions}
                      onChange={(e) => customize({ descriptions: e.target.checked })}
                    />
                  </label>
                ),
                dark: (
                  <label className="toggle">
                    深色模式
                    <input
                      type="checkbox"
                      checked={prefs.dark}
                      onChange={(e) => customize({ dark: e.target.checked })}
                    />
                  </label>
                ),
              })
            ) : type === "copy" ? (
              arrange(layout, {
                header,
                url: (
                  <label>
                    请选择并复制网址
                    <input readOnly value={book?.url ?? ""} onFocus={(e) => e.target.select()} />
                  </label>
                ),
              })
            ) : type === "site" ? (
              <SiteFields site={site} layout={layout} header={header} actions={footer} />
            ) : type === "sort" ? (
              <SortList items={cat ? groupItems(cat) : categories} layout={layout} fields={{ header, actions: footer }} />
            ) : type === "category" ? (
              arrange(layout, {
                header,
                name: (
                  <label>
                    分类名称
                    <input
                      name="name"
                      required
                      maxLength={32}
                      defaultValue={cat?.name}
                      placeholder="输入分类名称"
                    />
                  </label>
                ),
                symbol: (
                  <>
                    <label>分类图标</label>
                    <div className="symbols">
                      {symbols.map((s) => (
                        <label key={s} title={s}>
                          <input
                            type="radio"
                            aria-label={s}
                            name="symbol"
                            value={s}
                            defaultChecked={s === (cat?.symbol || "文件")}
                          />
                          <SymbolIcon symbol={s} />
                        </label>
                      ))}
                    </div>
                  </>
                ),
                actions: footer,
              })
            ) : type === "bookmark" ? (
              arrange(layout ?? defaultBookmarkLayout, {
                header,
                name: (
                  <label>
                    链接名称
                    <input
                      name="name"
                      required
                      maxLength={64}
                      defaultValue={book?.name}
                      placeholder="书签名称"
                    />
                  </label>
                ),
                url: (
                  <label>
                    网址
                    <input
                      name="url"
                      type="url"
                      required
                      maxLength={2048}
                      defaultValue={book?.url ?? ""}
                      placeholder="https://"
                    />
                  </label>
                ),
                description: (
                  <label>
                    描述
                    <input
                      name="description"
                      maxLength={256}
                      defaultValue={book?.description}
                      placeholder="可选"
                    />
                  </label>
                ),
                category: (
                  <label>
                    分类
                    <select name="category" defaultValue={book?.category ?? cat?.id}>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ),
                access: (
                  <label>
                    访问权限
                    <select
                      name="access"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value)}
                    >
                      {Object.entries(access).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                ),
                password: (
                  <>
                    {visibility === "password" && (
                      <label>
                        书签密码
                        <input
                          type="password"
                          autoComplete="new-password"
                          name="password"
                          minLength={6}
                          maxLength={256}
                          required={book?.access !== "password"}
                          placeholder={book?.access === "password" ? "留空保留原密码" : "至少 6 位"}
                        />
                      </label>
                    )}
                  </>
                ),
                actions: footer,
              })
            ) : type === "login" || type === "unlock" ? (
              arrange(layout, {
                header,
                hint: (
                  <p>
                    {type === "login"
                      ? "登录后即可在首页管理分类和书签。"
                      : "请输入「" + book?.name + "」的访问密码。"}
                  </p>
                ),
                password: (
                  <label>
                    {type === "login" ? "管理员密码" : "书签密码"}
                    <input
                      name="password"
                      type="password"
                      required
                      maxLength={256}
                      autoComplete={type === "login" ? "current-password" : "off"}
                    />
                  </label>
                ),
                actions: footer,
              })
            ) : (
              arrange(layout, {
                header,
                hint: type === "logout" ? <p>退出后将隐藏私有书签，返回访客模式。</p> :
                  <p>确定删除「{cat?.name ?? book?.name}」？此操作无法撤销。</p>,
                actions: footer,
              })
            )}
          </form>
        )}
      </dialog>
    </div>
  );
}
