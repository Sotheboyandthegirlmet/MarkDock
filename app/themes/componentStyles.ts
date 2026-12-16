// Defaults live below author styles in the cascade. These rules only enter the v2 iframe.
export const componentStyles = `
  .ls-page {
    --ls-surface:#fff; --ls-text:#202128; --ls-border:#e6e7ec; --ls-danger:#c63345;
    --ls-radius:14px; --ls-shadow:0 12px 36px #15142e29; --ls-accent:var(--accent);
  }
  .ls-page[data-dark="true"] {
    --ls-surface:#1e1e24; --ls-text:#f6f6f9; --ls-border:#36363d; --ls-danger:#ff949c;
  }
  .ls-page[data-tokens] {
    --ls-background:var(--md-background); --ls-surface:var(--md-surface); --ls-text:var(--md-text);
    --ls-muted:var(--md-muted); --ls-border:var(--md-border); --ls-danger:var(--md-danger);
    --ls-accent:var(--md-active); --ls-radius:var(--md-radius); --ls-shadow:var(--md-shadow);
    --ls-control-radius:var(--md-control-radius); --ls-border-width:var(--md-border-width);
    color-scheme:var(--md-scheme); color:var(--ls-text);
  }
  .ls-page[data-tokens] :focus-visible {outline-color:var(--ls-accent)}
  .ls-page[data-tokens] :is(.ls-dock,.ls-toast,.ls-context-menu) {border-width:var(--ls-border-width)}
  .ls-page[data-tokens] :is(.ls-dock-item,.ls-menu-item) {border-radius:var(--ls-control-radius)}
  .ls-dock,.ls-toast,.ls-context-menu {
    position:fixed; z-index:20; max-width:calc(100vw - 16px);
    font:14px/1.5 system-ui,sans-serif; text-align:left;
    color:var(--ls-text); background:var(--ls-surface); border:1px solid var(--ls-border);
    border-radius:var(--ls-radius); box-shadow:var(--ls-shadow);
  }
  .ls-dock,.ls-toast {
    left:50%; transform:translateX(-50%); bottom:calc(20px + env(safe-area-inset-bottom));
    display:flex; width:max-content; align-items:center; gap:4px; padding:7px;
  }
  .ls-dock-item,.ls-menu-item {
    display:flex; align-items:center; gap:8px; min-width:0;
    border-radius:calc(var(--ls-radius) * .65);
  }
  .ls-dock-item {position:relative; justify-content:center; width:40px; height:40px}
  .ls-dock-icon,.ls-menu-icon,.ls-menu-icon .symbol {display:inline-flex; flex:none}
  .ls-dock-icon svg {width:19px; height:19px}
  .ls-dock-label {display:none}
  .ls-dock-divider {flex:none; width:1px; height:20px; margin:0 3px; background:var(--ls-border)}
  .ls-dock-item::before {
    content:attr(data-label); position:absolute; bottom:calc(100% + 12px); visibility:hidden;
    padding:5px 9px; background:#22222a; color:#fff; border-radius:6px; font-size:12px;
    white-space:nowrap; pointer-events:none;
  }
  @media(hover:hover){.ls-dock-item:hover::before{visibility:visible}}
  .ls-dock-item:focus-visible::before{visibility:visible}
  .ls-dock-item[aria-expanded="true"]::before{display:none}
  .ls-dock-item[data-active="true"],.ls-dock-item[aria-expanded="true"],.ls-menu-item[data-active="true"],
  :is(.ls-dock-item,.ls-menu-item):is(:hover,:focus-visible) {
    background:color-mix(in srgb,var(--ls-accent) 14%,var(--ls-surface));
    color:var(--ls-accent);
  }
  .ls-context-menu {
    z-index:30; width:214px; max-height:calc(100dvh - 16px); overflow-y:auto;
    overscroll-behavior:contain; padding:6px;
  }
  .ls-context-menu[data-target="categories"] {width:248px; max-height:min(440px,60dvh)}
  .ls-menu-label,.ls-menu-title {overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
  .ls-menu-title {display:block; padding:6px 10px; font-weight:600}
  .ls-menu-item {width:100%; padding:8px 10px; text-align:left}
  .ls-menu-item[data-danger="true"] {color:var(--ls-danger)}
  .ls-menu-count {margin-left:auto}
  .ls-menu-icon,.ls-menu-icon svg {width:16px; height:16px}
  .ls-menu-divider {margin:5px 4px; border:none; border-top:1px solid var(--ls-border)}
  .ls-toast {bottom:calc(96px + env(safe-area-inset-bottom)); padding:9px 17px; gap:7px; pointer-events:none}
  @media(max-width:520px){
    .ls-dock {width:calc(100vw - 20px); gap:1px; padding:5px; justify-content:space-between}
    .ls-dock-divider {display:none}
    .ls-dock-item:first-child::before {left:0}
    .ls-dock-item:last-child::before {right:0}
    .ls-dock-icon svg {width:17px; height:17px}
  }
`;
