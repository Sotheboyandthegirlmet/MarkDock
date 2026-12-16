import type { MouseEvent, ReactNode } from "react";
import {
  ArrowUpDown, Bookmark, Folders, LayoutGrid, List, LogOut, Moon, Plus,
  Search, Settings2, Star, Sun, UserRound,
} from "lucide-react";
import type { Menu } from "./ContextMenu";

export type Actions = {
  run: (name: string, event: MouseEvent) => void;
  filter: string | number;
  sort: string;
  admin: boolean;
  dark: boolean;
  menu?: Menu["kind"];
};

// The dock and custom ls-action buttons expose the same command and menu state.
export function actionProps(actions: Actions, name: string) {
  const popup = name === "categories" || name === "sort" || name === "add";
  const active =
    name === "all" || name === "starred" ? actions.filter === name :
    name === "sort" ? actions.sort !== "default" :
    name === "login" ? actions.admin :
    name === "toggle-dark" ? actions.dark : false;
  return {
    "data-action": name,
    "data-active": active,
    "aria-pressed": ["all", "starred", "toggle-dark"].includes(name) ? active : undefined,
    "aria-haspopup": popup ? "menu" as const : undefined,
    "aria-expanded": popup ? actions.menu === name : undefined,
    onClick: (event: MouseEvent) => actions.run(name, event),
  };
}

type Props = {
  actions: Actions;
  sortLabel: string;
  layout?: string;
  dockClass?: string;
};

export default function Dock({ actions, sortLabel, layout, dockClass }: Props) {
  const themed = dockClass !== undefined;
  function button(name: string, icon: ReactNode, label: string, hint = label) {
    const props = actionProps(actions, name);
    const selected = props["data-active"] && name !== "toggle-dark";
    const legacy = name === "add" ? "create" : selected ? "selected" : "";
    return (
      <button
        {...props}
        aria-label={label}
        data-label={hint}
        className={themed ? "ls-dock-item" : legacy}
      >
        {themed ? (
          <>
            <span className="ls-dock-icon">{icon}</span>
            <span className="ls-dock-label">{label}</span>
          </>
        ) : icon}
      </button>
    );
  }
  return (
    <div className={themed ? ("ls-dock " + dockClass).trim() : "dock"} role="navigation" aria-label="浮动导航">
      {button("all", <Bookmark />, "全部书签")}
      {button("starred", <Star />, "星标书签")}
      {button("categories", <Folders />, "分类快速跳转")}
      {button("search", <Search />, "搜索书签")}
      <span className="ls-dock-divider" />
      {button("sort", <ArrowUpDown />, "排序 · " + sortLabel)}
      {button("add", <Plus />, "新建", "新建书签或分类")}
      {layout && button("layout", layout === "grid" ? <List /> : <LayoutGrid />, layout === "grid" ? "紧凑列表" : "卡片布局")}
      <span className="ls-dock-divider" />
      {button("toggle-dark", actions.dark ? <Sun /> : <Moon />, "切换明暗模式")}
      {button("settings", <Settings2 />, "外观设置")}
      {button("login", actions.admin ? <LogOut /> : <UserRound />, actions.admin ? "退出登录" : "管理员登录")}
    </div>
  );
}
