"use client";
import { useEffect, useState } from "react";
import type { Theme } from "./template";
import type { useTheme } from "./useTheme";

type Props = Pick<ReturnType<typeof useTheme>, "script" | "settings" | "preview"> & { theme: Theme };

function Inspector({ script, theme }: Pick<Props, "script" | "theme">) {
  const { diagnostics, running, enabled } = script;
  const [sample, setSample] = useState(diagnostics.read);
  useEffect(() => {
    setSample(diagnostics.read());
    if (!running) return;
    const timer = setInterval(() => setSample(diagnostics.read()), 500);
    return () => clearInterval(timer);
  }, [diagnostics, running]);
  return (
    <>
      <div className="themeToolsRow">
        <strong>QuickJS WASM</strong>
        <span>{!enabled ? "已全局停用" : !running ? "已停止" : sample.status}</span>
      </div>
      {running && <>
        <dl>
          <div><dt>动画帧率</dt><dd>{sample.fps} FPS</dd></div>
          <div><dt>定时器</dt><dd>{sample.timers}</dd></div>
          <div><dt>JS 内存</dt><dd>{(sample.memory / 1048576).toFixed(2)} / 16 MiB</dd></div>
          <div><dt>脚本存储</dt><dd>{(sample.storage / 1024).toFixed(1)} / 256 KiB</dd></div>
          <div><dt>画布</dt><dd>{theme.canvases.length}</dd></div>
          <div><dt>包内模块</dt><dd>{Object.keys(theme.modules ?? {}).length}</dd></div>
        </dl>
        {sample.error && <p className="danger">{sample.error}</p>}
        <pre aria-label="脚本日志">{sample.logs.join("\n") || "暂无脚本日志"}</pre>
      </>}
      {enabled && <div className="themeToolsRow">
        <button type="button" onClick={script.restart}>重启脚本</button>
        <button type="button" disabled={!running} onClick={script.stop}>停止脚本</button>
      </div>}
    </>
  );
}

export function ThemeTools({ theme, script, settings, preview }: Props) {
  const [open, setOpen] = useState(false);
  const { values, change } = settings;
  return (
    <>
      {values && <section className="themeTools" aria-label="主题自定义设置">
        <div className="themeToolsRow">
          <strong>主题自定义设置</strong>
          <button type="button" onClick={() => change()}>恢复默认</button>
        </div>
        {preview && <small>预览调整仅在应用主题后保存</small>}
        {theme.settings.map(field => {
          const { key, label } = field;
          const value = values[key];
          if (field.type === "switch") return (
            <label key={key} className="toggle">
              <bdi>{label}</bdi>
              <input type="checkbox" checked={!!value} onChange={e => change(key, e.currentTarget.checked)} />
            </label>
          );
          if (field.type === "color") return (
            <label key={key} className="themeToolsRow">
              <bdi>{label}</bdi>
              <code>{String(value)}</code>
              <input type="color" aria-label={label} value={String(value)} onChange={e => change(key, e.currentTarget.value)} />
            </label>
          );
          return (
            <label key={key}>
              <span className="themeToolsRow"><bdi>{label}</bdi><span>{String(value)}</span></span>
              <input type="range" aria-label={label} min={field.min} max={field.max} step={field.step}
                value={Number(value)} onChange={e => change(key, e.currentTarget.valueAsNumber)} />
            </label>
          );
        })}
      </section>}
      <details className="themeTools" onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>主题开发者工具</summary>
        {open && <Inspector script={script} theme={theme} />}
      </details>
    </>
  );
}
