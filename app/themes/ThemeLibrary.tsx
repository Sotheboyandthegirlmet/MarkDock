"use client";
import { useEffect, useState } from "react";
import { Check, CloudUpload, Download, Ellipsis, LockKeyhole, Monitor, RefreshCw, Trash2, Upload } from "lucide-react";
import { addPrivate, itemKey, listLocal, listPrivate, packageFile, readItem, removeLocal, removePrivate, type LibraryItem } from "./library";
import { storageKey } from "./startup";
import { builtinKeys, builtins, builtinURL } from "./builtins";
import { ThemeTools } from "./ThemeTools";
import { readPreference, type useTheme } from "./useTheme";

type Props = { admin: boolean; themes: ReturnType<typeof useTheme>; close: () => void };

function size(bytes: number) {
  return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + " KiB" : (bytes / 1048576).toFixed(1) + " MiB";
}

export function ThemeLibrary({ admin, themes, close }: Props) {
  const { theme } = themes;
  const [local, setLocal] = useState<LibraryItem[]>([]);
  const [remote, setRemote] = useState<LibraryItem[]>();
  const [refresh, setRefresh] = useState(0);
  const [menu, setMenu] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = saving || themes.busy;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError("");
    setRemote(undefined);
    if (admin) listPrivate(signal).then(items => {
      if (!signal.aborted) setRemote(items);
    }).catch(reason => {
      if (!signal.aborted) setError(reason.message || "私有库暂不可用");
    });
    async function load() {
      try {
        const items = await listLocal(readPreference(storageKey));
        if (!signal.aborted) setLocal(items);
      } catch {
        if (!signal.aborted) setError("无法读取部分本机主题，请检查浏览器存储");
      }
    }
    void load();
    return () => controller.abort();
  }, [admin, refresh]);

  async function manage(item: LibraryItem, action: "copy" | "download" | "delete") {
    setError("");
    setSaving(true);
    try {
      if (action === "delete") {
        if (item.source) {
          removeLocal(item);
          setLocal(items => items.filter(row => row.id !== item.id));
        } else {
          await removePrivate(item.id);
          setRemote(items => items?.filter(row => row.id !== item.id));
        }
      } else {
        const file = packageFile(await readItem(item));
        if (action === "copy") {
          const saved = await addPrivate(file);
          setRemote(items => [saved, ...(items ?? []).filter(row => row.id !== saved.id)]);
        } else {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(file);
          link.download = file.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        }
      }
      setMenu("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "主题操作失败，请重试");
    } finally {
      setSaving(false);
    }
  }

  function row(item: LibraryItem) {
    const { id, name, source, version } = item;
    const key = itemKey(item);
    const active = themes.currentKey === key;
    const open = menu === key;
    const duplicate = (source ? local : remote)?.some(row => row.name === name && row.id !== id);
    const copied = source && remote?.some(value => value.id === id);
    return (
      <li key={key} data-selected={active}>
        <button type="button" className="librarySelect" aria-pressed={active} disabled={busy}
          onClick={() => themes.inspect(item, close)}>
          <span className="libraryIcon" aria-hidden="true" style={{ backgroundColor: "hsl(" + parseInt(id.slice(0, 4), 16) % 360 + " 46% 43%)" }}>
            {Array.from(name)[0]}
          </span>
          <span className="libraryName">
            <bdi className="truncate">{name}</bdi>
            <small>API v{version} · {size(item.size)}{duplicate && " · " + id.slice(0, 6)}{copied ? " · 已同步" : ""}</small>
          </span>
          {active && <Check size={16} aria-label={themes.preview ? "预览中" : "使用中"} />}
        </button>
        <button type="button" className="icon" aria-label={"管理主题 " + name} aria-expanded={open}
          disabled={busy} onClick={() => { setMenu(open ? "" : key); setConfirm(false); }}>
          <Ellipsis size={17} />
        </button>
        {open && <div className="libraryActions">
          {confirm ? <>
            <p>从{source ? "本机" : "所有设备的私有库"}删除「<bdi>{name}</bdi>」？此操作无法撤销。</p>
            <button type="button" disabled={busy} onClick={() => setConfirm(false)}>取消</button>
            <button type="button" className="danger" disabled={busy} onClick={() => manage(item, "delete")}>确认删除</button>
          </> : <>
            {admin && source && !copied && <button type="button" disabled={busy} onClick={() => manage(item, "copy")}>
              <CloudUpload size={15} />存入私有库
            </button>}
            <button type="button" disabled={busy} onClick={() => manage(item, "download")}><Download size={15} />下载 ZIP</button>
            <button type="button" className="danger" disabled={busy || active || themes.preview}
              title={active || themes.preview ? "请先切换主题或退出预览" : undefined}
              onClick={() => setConfirm(true)}><Trash2 size={15} />删除</button>
          </>}
        </div>}
      </li>
    );
  }

  return (
    <div className="themeLibrary">
      <section aria-label="内置主题">
        <div className="themeHeading">
          内置主题
          <div className="themeDownloads">
            {builtinKeys.map(key => (
              <a key={key} download href={builtinURL(key)} aria-label={"下载" + builtins[key].name + " ZIP"}>
                <Download size={14} />{builtins[key].name}
              </a>
            ))}
          </div>
        </div>
        <div className="themeChoices">
          <button type="button" disabled={busy} aria-pressed={!theme} onClick={() => themes.apply(true)}>
            <span className="linearSample" />
            Linear
            {!theme && <Check size={16} />}
          </button>
          {builtinKeys.map(key => (
            <button key={key} type="button" disabled={busy} aria-pressed={themes.currentKey === key}
              onClick={() => themes.inspect(key, close)}>
              <span className={builtins[key].sample} />
              {builtins[key].name}
              {themes.currentKey === key && <Check size={16} />}
            </button>
          ))}
        </div>
      </section>
      <div className="themeFiles">
        <label>
          <Upload size={16} />
          {themes.busy ? "正在读取…" : admin ? "导入 ZIP 到私有库" : "导入主题 ZIP"}
          <input
            aria-label="导入主题 ZIP"
            type="file"
            accept=".zip"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void themes.inspect(file, close);
            }}
          />
        </label>
      </div>
      {themes.issue && <p role="alert">{themes.issue}</p>}
      {admin && <section aria-label="私有主题库">
        <div className="libraryHeading">
          <LockKeyhole size={14} />私有主题库 {remote && <small>{remote.length}</small>}
          <button type="button" className="icon" aria-label="刷新主题库" disabled={busy}
            onClick={() => { setRefresh(value => value + 1); setMenu(""); }}><RefreshCw size={14} /></button>
        </div>
        <small>仅管理员可见，各设备可选不同主题。</small>
        {remote?.length ? <ul>{remote.map(row)}</ul> : !remote && !error && <small>正在读取…</small>}
      </section>}
      {local.length > 0 && <section aria-label="本机主题">
        <div className="libraryHeading"><Monitor size={14} />本机主题 <small>{local.length}</small></div>
        <ul>{local.map(row)}</ul>
      </section>}
      {error && <p role="alert">{error}</p>}
      <label className="toggle themeScripts">
        启用主题脚本
        <input type="checkbox" checked={themes.script.enabled} onChange={e => themes.script.toggle(e.target.checked)} />
      </label>
      {theme?.script && !!theme.permissions.length && (
        <small>脚本权限 · {theme.permissions.map((name) => ({
          events: "交互与时间", ui: "主题元素与动画", storage: "独立存储", media: "音视频控制",
          bookmarks: "书签统计", appearance: "外观", canvas: "画布绘图与动画",
        })[name]).join("、")}</small>
      )}
      {theme?.script && <ThemeTools theme={theme} script={themes.script} settings={themes.settings}
        preview={themes.preview} />}
    </div>
  );
}
