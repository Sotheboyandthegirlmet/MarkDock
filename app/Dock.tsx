import type { MouseEvent, ReactNode } from "react";
import {
  ArrowUpDown, Bookmark, Check, FolderPlus, Folders, House, LayoutGrid, List, LogOut, Moon, Plus,
  Search, Settings2, PanelLeft, X, Globe, Star, Sun, UserRound,
} from "lucide-react";
import type { Menu } from "./ContextMenu";

export type Actions = {
  run: (name: string, event: MouseEvent) => void;
  filter: string | number;
  sort: string;
  sortLabel: string;
  admin: boolean;
  dark: boolean;
  layout: string;
  sidebar: boolean;
  menu?: Menu["kind"];
};

// The dock and custom ls-action buttons expose the same command and menu state.
export function actionProps(actions: Actions, name: string) {
  const popup = name === "categories" || name === "sort" || name === "add";
  const active =
    name === "all" || name === "starred" ? actions.filter === name :
    name === "sort" ? actions.sort !== "default" :
    name === "sidebar" ? actions.sidebar :
    name === "layout" ? actions.layout === "list" :
    name.startsWith("sort-") ? name === "sort-" + actions.sort :
    name === "login" ? actions.admin :
    name === "toggle-dark" ? actions.dark : false;
  return {
    "data-action": name,
    "data-active": active,
    "aria-pressed": ["all", "starred", "toggle-dark", "layout", "sidebar", "sort-default", "sort-name", "sort-latest"].includes(name) ? active : undefined,
    "aria-haspopup": popup ? "menu" as const : undefined,
    "aria-expanded": popup ? actions.menu === name : undefined,
    onClick: (event: MouseEvent) => actions.run(name, event),
  };
}

export function dockCommands(actions: Actions, layout?: string) {
  return {
    all: { icon: Bookmark, label: "全部书签" },
    starred: { icon: Star, label: "星标书签" },
    categories: { icon: Folders, label: "分类快速跳转" },
    search: { icon: Search, label: "搜索书签" },
    sort: { icon: ArrowUpDown, label: "排序 · " + actions.sortLabel },
    add: { icon: Plus, label: "新建" },
    "add-bookmark": { icon: Plus, label: "新增书签" },
    "add-category": { icon: FolderPlus, label: "新增分类" },
    "toggle-dark": { icon: actions.dark ? Sun : Moon, label: "切换明暗模式" },
    settings: { icon: Settings2, label: "外观设置" },
    login: { icon: actions.admin ? LogOut : UserRound, label: actions.admin ? "退出登录" : "管理员登录" },
    sidebar: { icon: PanelLeft, label: actions.sidebar ? "收起侧栏" : "展开侧栏" },
    clear: { icon: X, label: "清空搜索" },
    site: { icon: Globe, label: "站点设置" },
    "sort-default": { icon: ArrowUpDown, label: "自定义排序" },
    "sort-name": { icon: ArrowUpDown, label: "按名称排序" },
    "sort-latest": { icon: ArrowUpDown, label: "最新添加" },
    "sort-categories": { icon: ArrowUpDown, label: "分类排序" },
    "sort-pinned": { icon: ArrowUpDown, label: "置顶排序" },
    layout: { icon: layout === "grid" ? List : LayoutGrid, label: layout === "grid" ? "紧凑列表" : "卡片布局" },
  };
}

export function commandIcon(commands: ReturnType<typeof dockCommands>, name?: string) {
  if (!name) return null;
  const Icon = name === "home" ? House : name === "star" ? Star : name === "check" ? Check :
    commands[name as keyof typeof commands]?.icon;
  return Icon ? <Icon /> : null;
}

type Props = {
  actions: Actions;
  layout?: string;
  dockClass?: string;
  content?: ReactNode;
};

export default function Dock({ actions, layout, dockClass, content }: Props) {
  const themed = dockClass !== undefined;
  const commands = dockCommands(actions, layout);
  function button(name: keyof typeof commands) {
    const { icon: Icon, label } = commands[name];
    const props = actionProps(actions, name);
    const selected = props["data-active"] && name !== "toggle-dark";
    const legacy = name === "add" ? "create" : selected ? "selected" : "";
    return (
      <button
        {...props}
        aria-label={label}
        data-label={name === "add" ? "新建书签或分类" : label}
        className={themed ? "ls-dock-item" : legacy}
      >
        {themed ? (
          <>
            <span className="ls-dock-icon"><Icon /></span>
            <span className="ls-dock-label">{label}</span>
          </>
        ) : <Icon />}
      </button>
    );
  }
  return (
    <div className={themed ? ("ls-dock " + dockClass).trim() : "dock"} role="navigation" aria-label="浮动导航">
      {content ?? (
        <>
          {button("all")}
          {button("starred")}
          {button("categories")}
          {button("search")}
          <span className="ls-dock-divider" />
          {button("sort")}
          {button("add")}
          {layout && button("layout")}
          <span className="ls-dock-divider" />
          {button("toggle-dark")}
          {button("settings")}
          {button("login")}
        </>
      )}
    </div>
  );
}
