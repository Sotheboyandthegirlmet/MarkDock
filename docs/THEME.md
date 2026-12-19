# MarkDock 主题制作规范

把本文件和设计需求一起交给 AI 即可。所有示例使用 ZIP 内的相对路径。文中的文件名、标签、字段和接口区分大小写。

## 交给 AI 的提示词

> 为 MarkDock 制作可直接导入的离线导航主题。以用户的风格、素材、布局和交互要求为准，按本文的文件、模板与脚本约定实现。无需访问项目源码、运行宿主或下载示例。示例只示范接口，配色和构图请独立设计。
>
> 先保证搜索、分类折叠、打开书签、菜单、排序手柄和外观设置在关闭脚本时仍能用。用真实数据占位符，保留长标题、无描述、密码书签、空列表、窄屏和键盘焦点的呈现。为启动、主画面、菜单和系统弹窗选定一致的配色。装饰层不能遮住操作。
>
> 按需增加脚本，只申请实际使用的权限。对无法实现的需求指出具体限制并给出可用的离线替代，例如把实时天气改为用户切换的天气场景，标明模拟效果。缺少素材时用原创 CSS、静态 SVG 或受控绘图，禁止引用不存在的文件。
>
> 按文末清单逐项检查。优先交付一个 ZIP，附操作入口和实际验证结果。无法附文件时，按路径逐个给出完整文件和打包命令。禁止省略代码、留待办或要求用户到项目里补文件。区分静态检查与实际导入结果。

## 按需求选接口

| 设计需求 | 实现位置 | 边界 |
|---|---|---|
| 页面布局、卡片、搜索、分类目录 | [最小主题](#最小主题)、[数据和布局](#数据和布局)、[重排首页与状态](#重排首页与状态) | 书签、权限与搜索由系统绑定，不能在脚本中遍历或改写书签 |
| 时钟、昼夜、视差、滚动进度 | [动态主题 API](#动态主题-api)、[本地媒体](#原生标签与本地媒体) | 可只用 HTML 与 CSS |
| 启动画面、明暗色、弹窗 | [startup](#启动画面)、[tokens](#全局设计变量)、[system](#系统样式)、[系统布局插槽](#系统布局插槽) | 主页面只用清单和插槽，主题 CSS 作用于主题页 |
| 工具栏、菜单、提示 | [导航选择](#导航选择)、[组件模板](#组件-html-模板)、[组件样式](#组件样式-api) | 复用操作名、系统文字和权限 |
| 换景、计数、个性化设置、媒体控制 | [完整脚本主题](#完整脚本主题)、[MarkDock API](#markdock-api)、[设置与模块](#自定义设置与本地模块) | 用户设置由系统保存，脚本数据用 `storage` |
| 粒子壁纸、可点击的插画 | [Canvas 2D](#canvas-2d-绘图)、[组合画布](#组合全屏和局部画布) | 全屏层穿透点击，局部画布可接收指针 |
| 交付与排错 | [文件及权限](#文件及权限)、[打包与验收](#打包与验收) | 只打包白名单文件 |

## 包结构与清单

```text
主题.zip
├── theme.json        必需，严格 JSON
├── index.html        必需，HTML 片段
├── style.css         必需，可为空
├── assets/           可选，图片、字体、音视频
├── components/       可选，搜索、分类、书签、导航、菜单、提示
├── states/           可选，空状态、加载、预览、错误
├── dialogs/          可选，系统弹窗插槽
├── theme.js          仅在声明 script 时提供
└── scripts/          可选，只放入口引用的本地 JS 模块
```

- 文件直接放在 ZIP 根目录，文本编码 UTF-8。目录内只允许本文列出的文件，不嵌套目录。可选根文件 `preview.webp` 不参与页面渲染。
- `theme.json` 必填 `name`（非空，最长 40 个 UTF-16 码元）和数字 `apiVersion`。后者是导入器的格式标识。纯模板可用 `2`，含脚本、设置、模块或画布用 `3`，后者也接受全部纯模板能力。已有 `1` 包可继续导入，沿用原有基础标签和宿主导航。
- 可选顶层字段为 `startup`、`tokens`、`system`、`script`、`settings`。把用到的字段合并进**同一个对象**。不要把其他示例的清单整份覆盖上去。`script` 和 `theme.js` 必须成对，`settings` 和 `scripts/` 依赖入口。
- 主题页所有 `ls-*` 标签显式闭合。空标签内部不留空格或换行。只在文本中写 `{{ 字段 }}`，不支持属性绑定、表达式、三元运算、任意循环或插入 HTML。
- 样式用 `style.css` 或本地编译的常规 Tailwind 类。脚本只写在包内 JS 文件，禁止 `<script>`、`onclick`、外部请求、CDN、手写 data URL 和浏览器插件。

```text
index.html
├── ls-search                 恰好一个，空
├── ls-groups                 恰好一个，系统按组展开
│   ├── ls-category           恰好一个，分类折叠按钮
│   └── 容器 → ls-bookmark    恰好一个，系统按书签展开
│       └── ls-favicon        可选，空
└── ls-dock                   最多一个，空。省略时必须提供 ls-action name="settings"
```

以上结构允许套普通容器。搜索、分组、分类、书签和导航不能包在 `ls-if` 中。搜索和导航在所有循环外。书签内容会进入打开按钮，内部不要再放按钮。除系统布局插槽外，`ls-*` 通用属性只有 `class`，`ls-action ls-if ls-icon ls-command ls-menu-items ls-button ls-canvas` 另支持 `name`，画布另有 `width height layer`。

## 最小主题

**theme.json**

```json
{ "apiVersion": 2, "name": "青瓷" }
```

**index.html** 只写片段。所有 ls 标签必须有闭合标签。

```html
<main class="mx-auto max-w-5xl p-6">
  <h1 class="text-2xl font-bold">{{ site.name }}</h1>
  <ls-search class="my-6 border rounded-lg px-4 py-2"></ls-search>
  <ls-groups class="mb-8">
    <ls-category class="font-bold">{{ name }} · {{ count }}</ls-category>
    <div class="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
      <ls-bookmark class="card rounded-lg p-4">
        <ls-favicon></ls-favicon>
        <span class="block truncate">{{ name }}</span>
        <ls-if name="starred">★</ls-if>
        <ls-if name="locked">需要密码</ls-if>
        <small class="block truncate">{{ description }}</small>
      </ls-bookmark>
    </div>
  </ls-groups>
  <ls-dock></ls-dock>
</main>
```

**style.css** 可以为空。用类选择器设置样式。系统会在渲染前将 ls 标签转换为普通元素。

```css
body { background: #eef6f3; color: #21433c }
.card { background: white; border: 1px solid #ceded8 }
.card:hover { border-color: var(--accent) }
[data-pinned="true"] .card { background: #fff8dd }
.ls-page[data-dark="true"] { background: #13201e; color: #eee; min-height: 100vh }
.ls-page[data-dark="true"] .card { background: #243733 }
```

## 完整脚本主题

**远山** · 将下面四个文件直接打包，无需图片或依赖。点击「换一幅」切换十二组山形，在主题自定义设置中调落日颜色。两次换景至少间隔 150 毫秒，避免连续触发存储限额。插画只在初始化、换景、改色时重绘。停用脚本后由 CSS 绘制封面。

```text
ls-button name="next" → action:next → storage.set("scene", …) → paint()
settings.sun          → onChange                             → paint()
paint()               → canvas.get("land") 绘图 + ui.setText("plate", …)
```

**theme.json**

```json
{
  "apiVersion": 3,
  "name": "远山",
  "startup": { "background": "#f6f4ed", "dark": { "background": "#142426" } },
  "tokens": {
    "background": "#f6f4ed", "surface": "#fffef9", "text": "#193d39", "accent": "#21645c",
    "border": "#d8dfd8", "radius": "14px",
    "dark": {
      "background": "#142426", "surface": "#203638", "text": "#f1f3e5",
      "accent": "#a8ddcb", "border": "#385254"
    }
  },
  "script": { "entry": "theme.js", "permissions": ["canvas", "events", "ui", "storage"] },
  "settings": [
    { "key": "sun", "label": "落日颜色", "type": "color", "default": "#ee8355" }
  ]
}
```

**index.html**

```html
<main class="atlas">
  <header class="mast">
    <h1>{{ site.name }}</h1>
    <time>{{ date }}　{{ weekday }}　{{ time }}</time>
  </header>
  <section class="print">
    <ls-canvas class="land" name="land" width="1200" height="240"></ls-canvas>
    <ls-button class="turn" name="next">换一幅 ↗</ls-button>
  </section>
  <div class="bar">
    <span data-theme-id="plate">远山</span>
    <span>{{ total.bookmarks }} 枚书签 · {{ total.starred }} 枚星标</span>
  </div>
  <ls-search class="find"></ls-search>
  <ls-groups>
    <ls-category class="heading">{{ name }}　{{ count }}</ls-category>
    <div class="shelf">
      <ls-bookmark class="link">
        <ls-favicon class="icon"></ls-favicon>
        <span class="copy">
          <strong><ls-if name="starred">★ </ls-if>{{ name }}</strong>
          <ls-if name="locked">需要密码</ls-if>
          <ls-if name="has-description">{{ description }}</ls-if>
        </span>
      </ls-bookmark>
    </div>
  </ls-groups>
  <ls-dock></ls-dock>
</main>
```

**style.css**

```css
body { padding: 0 }
.ls-page { min-height: 100dvh; background: var(--ls-background); color: var(--ls-text) }
.atlas { max-width: 1120px; margin: auto; padding: 4vh 5vw 120px }
.mast, .bar { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px }
.mast { margin-bottom: 16px }
h1 { font: bold 2rem Georgia, serif; overflow-wrap: anywhere }
time, .bar { font-size: 13px; font-variant-numeric: tabular-nums; color: var(--ls-muted) }
.print {
  position: relative; overflow: hidden; height: clamp(138px, 18vw, 210px); border-radius: 16px;
  background: radial-gradient(circle at 68% 32%, #ee8355 0 28px, transparent 29px),
    linear-gradient(165deg, transparent 55%, #376766 55%), linear-gradient(#bbd8d6, #ffe2b6);
}
.land { width: 100%; height: 100%; object-fit: cover; object-position: 67% center }
.turn { position: absolute; bottom: 14px; right: 14px; padding: 9px 16px; border-radius: 24px;
  background: #fffef9; color: #193d39 }
.turn:disabled { display: none }
.turn:hover { background: #ffdfb9 }
.bar { margin: 10px 0 24px }
.find, .link { width: 100%; background: var(--ls-surface); border: 1px solid var(--ls-border); border-radius: 12px }
.find { padding: 14px 18px }
.heading { margin: 24px 0 10px; font-weight: 700; overflow-wrap: anywhere; max-width: 85% }
.shelf { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 218px), 1fr)) }
[data-layout="list"] .shelf { grid-template-columns: 1fr }
.link { display: flex; gap: 12px; align-items: center; text-align: left; padding: 12px 30px 12px 14px; min-height: 74px }
.link:hover, .find:focus { border-color: var(--ls-accent) }
.copy { min-width: 0; font-size: 13px; color: var(--ls-muted) }
.copy > * { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
.copy strong { font-size: 15px; color: var(--ls-text) }
```

**theme.js**

```js
const { canvas, settings, storage, ui, on } = MarkDock
const land = canvas.get("land")
if (!land) throw new Error("Missing land")
const pen = land.getContext("2d")
const saved = storage.get("scene")
let scene = typeof saved === "number" ? saved : 0

function paint() {
  const sky = pen.createLinearGradient(0, 0, 0, 240)
  sky.addColorStop(0, "#bbd8d6")
  sky.addColorStop(1, "#ffe2b6")
  pen.fillStyle = sky
  pen.fillRect(0, 0, 1200, 240)
  pen.fillStyle = settings.get("sun")
  pen.beginPath()
  pen.arc(806, 76, 36, 0, Math.PI * 2)
  pen.fill()
  const colors = ["#92b2a4", "#53817a", "#204d4e"]
  colors.forEach((color, i) => {
    pen.fillStyle = color
    pen.beginPath()
    pen.moveTo(0, 240)
    for (let x = 0; x <= 1200; x += 10) {
      const t = x / 78 + scene * 1.7 + i * 2
      pen.lineTo(x, 122 + i * 39 + 26 * Math.sin(t) + 7 * Math.sin(3.7 * t))
    }
    pen.lineTo(1200, 240)
    pen.closePath()
    pen.fill()
  })
  ui.setText("plate", "远山　/　" + String(scene + 1).padStart(2, "0"))
}

on("ready", paint)
settings.onChange("sun", paint)
let nextAt = 0
on("action:next", () => {
  const now = Date.now()
  if (now < nextAt) return
  nextAt = now + 150
  scene = (scene + 1) % 12
  storage.set("scene", scene)
  paint()
})
```

## 启动画面

`startup` 为可选配置。它只影响首页刷新到主题就绪之间的画面。正式页面仍由包内的 HTML 和 CSS 绘制。让两边使用一致的背景图、裁切位置和颜色，可以减少切换时的跳变。

以下是带素材的清单。提供 `assets/afternoon.png` 和 `assets/night.png`，或把所有 `image` 字段替换为实际文件路径。没有素材时删掉 `image`，直接用 `background` 或 `gradient`。

```json
{
  "apiVersion": 2,
  "name": "湖畔",
  "startup": {
    "background": "#286abe",
    "image": "assets/afternoon.png",
    "backgroundSize": "cover",
    "backgroundPosition": [50, 100],
    "skeleton": { "panel": "#282542", "card": "#393655" },
    "periods": {
      "night": { "background": "#101336", "image": "assets/night.png" }
    },
    "dark": {
      "background": "#101336",
      "image": "assets/night.png",
      "skeleton": { "panel": "#17182d" }
    },
    "narrow": { "backgroundPosition": [92, 100] },
    "transition": { "duration": 120 }
  }
}
```

| 场景字段 | 取值和效果 |
| --- | --- |
| `background` | 六位十六进制底色，如 `#101336`。 |
| `image` | ZIP 内 `assets/` 目录下的 PNG、JPG、JPEG 或 WebP 文件。用静态图片作为视频封面，启动期间不播放视频。 |
| `backgroundSize` | `cover` 默认铺满并裁切，`contain` 完整显示，`stretch` 拉伸铺满，`height` 按高度等比缩放。 |
| `backgroundPosition` | 水平和垂直位置各取 0–100 的整数，默认居中。`[50, 100]` 表示底部居中。 |
| `gradient` | 2–4 个六位十六进制颜色，从上到下均匀渐变，绘制在图片下方。 |
| `skeleton.panel`、`skeleton.card` | 面板与书签卡片的轮廓填充色，均使用六位十六进制颜色。 |
| `pixelated` | 布尔值，像素画可设为 `true`，默认关闭。 |
| `brightness`、`saturation` | 0–100 的整数百分比，默认均为 100。对整个启动画面生效，包括轮廓。 |

场景按下列顺序合并，后面的字段覆盖前面同名字段。未指定的值沿用上一级，`skeleton` 的两个颜色独立继承。

1. 读取 `startup` 基础场景。
2. 采用浏览器本地时间对应的 `periods`。06:00 起为 `morning`，12:00 起为 `afternoon`，18:00 起为 `evening`，22:00 至次日 06:00 为 `night`。
3. MarkDock 深色模式下依次应用 `dark` 和 `dark.periods` 对应场景。
4. 刷新时窗口宽高比小于或等于 5:4，再应用 `narrow`。

`transition.duration` 仅放在 `startup` 根层，接受 0–300 的整数毫秒，默认 100。设为 0 或系统开启「减少动态效果」时立即显示主题。该时长只控制启动画面淡出，不给加载过程额外加等待时间。

**资源与首帧**

- 启动图去重后合计最多 256 KiB，仍计入主题包原有预算。只接受包内图片路径，不支持远程地址、手写 data URL、SVG、视频文件或自定义 CSS。载入视频壁纸时，可将 `<video poster="assets/cover.webp">` 的封面路径同时填入 `startup.image`。
- `periods` 的每一项与 `narrow` 只接收上表场景字段。`dark` 额外允许 `periods`。不要把 `transition`、`narrow` 或 `dark` 继续嵌套。
- 渐变、视频和 Canvas 无法自动还原。提供同色底图或封面。使用全屏背景画布时，在入口或 `ready` 里提交首帧。封面等待脚本首批结果最多 750 毫秒。脚本停用或初始化失败时直接显示静态布局。

## 全局设计变量

可以在 `theme.json` 中加入 `tokens`。只想改圆角时写 `"tokens": { "radius": "12px" }` 即可。下例可以直接替换最小主题的 `theme.json`。

```json
{
  "apiVersion": 2,
  "name": "青瓷",
  "startup": { "background": "#eef6f3" },
  "tokens": {
    "background": "#eef6f3",
    "surface": "#ffffff",
    "text": "#21433c",
    "muted": "#496b60",
    "accent": "#116957",
    "danger": "#ae2842",
    "border": "#aac9be",
    "radius": "18px",
    "controlRadius": "8px",
    "borderWidth": "1px",
    "blur": "6px",
    "shadow": "medium",
    "dark": {
      "background": "#13201e",
      "surface": "#203630",
      "text": "#edf9f3",
      "muted": "#bdd7cc",
      "accent": "#7edac1",
      "danger": "#ffaaba",
      "border": "#57796e"
    }
  }
}
```

预览时立即生效。取消预览会恢复先前主题，应用后刷新仍然有效。打开「外观设置 → 深色模式」时，`tokens.dark` 会覆盖同名基础值，其余值继续沿用。可以只配置 `dark`。未声明变量或当前模式下没有有效字段时保留原有样式。

| 字段 | 用途 | 允许的值 |
| --- | --- | --- |
| `surface` | 弹窗、菜单、导航、提示和预览条的底色 | `#RRGGBB` |
| `background` | 输入框、下拉框、排序行和次级面板的底色，未指定 surface 时也用作面板底色 | `#RRGGBB` |
| `text`、`muted` | 正文和次要文字、占位符 | `#RRGGBB` |
| `accent` | 主按钮、标题、焦点、选中项。省略时使用个人主题色 | `#RRGGBB` |
| `danger` | 删除、错误和危险操作 | `#RRGGBB` |
| `border`、`borderWidth` | 边框颜色和宽度 | `#RRGGBB`、`1px` 至 `3px` |
| `radius` | 面板圆角 | `0px` 至 `32px` |
| `controlRadius` | 按钮、表单控件和菜单项圆角。省略时取已指定面板圆角的一半，四舍五入 | `0px` 至 `20px` |
| `blur` | 系统弹窗背后的模糊程度 | `0px` 至 `20px` |
| `shadow` | 面板阴影预设，像素背包采用硬边阴影 | `none`、`small`、`medium`、`large`、`hard` |

所有长度写成带 `px` 的整数字符串。变量不接受 CSS 函数、透明色、URL、额外字段或多层 `dark`。导入报错时可按字段路径定位，例如 `tokens.dark.radius`。启动底色仍单独由 `startup.background` 指定。

**系统界面**　 变量应用于书签和分类编辑、排序、站点与外观设置、登录退出、密码解锁、复制链接、删除确认、错误提示、预览条及独立设置入口。系统保留结构、表单、文案、操作权限和焦点管理。主页面只通过下方的系统样式接口使用校验过的包内字体和图片。系统按面板底色为原生控件选择明暗模式，检查正文、次要文字、强调文字和危险提示与面板的对比度。低于 4.5∶1 时会换用可读颜色，主按钮自动选择黑色或白色文字。输入底色或边框难以辨认时也会回退。

**主题页面**　 默认导航、菜单和成功提示会读取相同变量。在 `style.css` 中可用 `--ls-background`、`--ls-surface`、`--ls-text`、`--ls-muted`、`--ls-accent`、`--ls-danger`、`--ls-border`、`--ls-border-width`、`--ls-radius`、`--ls-control-radius` 和 `--ls-shadow`。其中 `--ls-accent` 是适合在面板上显示的强调文字色，`--accent` 仍是用户选择的个人主题色。主题自己的 CSS 可以在 iframe 内覆盖这些默认值，不影响系统弹窗。

```css
.ls-page[data-tokens] {
  min-height: 100dvh;
  background: var(--ls-background);
  color: var(--ls-text);
}
.ls-page[data-tokens] .card {
  background: var(--ls-surface);
  border: var(--ls-border-width) solid var(--ls-border);
  border-radius: var(--ls-control-radius);
}
```

## 系统样式

可选用 `theme.json` 的 `system`。下例能直接替换最小主题的配置，无需额外文件。只配置 `system` 时自动补齐默认配色。

```json
{
  "apiVersion": 2,
  "name": "青瓷",
  "tokens": { "accent": "#146959", "radius": "18px", "dark": { "accent": "#8ddccc" } },
  "system": {
    "dialog": { "width": "510px", "motion": "rise", "duration": "180ms" },
    "login.dialog": { "width": "380px", "motion": "zoom" },
    "backdrop": { "background": "#10242370", "blur": "6px" },
    "form": { "padding": "24px", "gap": "18px" },
    "title": { "fontSize": "21px", "fontWeight": "700" },
    "input": { "height": "44px", "borderRadius": "10px" },
    "bookmark.input:focus": { "borderColor": "#258370" },
    "primary": { "background": "linear-gradient(135deg, #125e50, #184738)", "transition": "120ms" },
    "primary:hover": { "background": "#20473a" },
    "preview": { "motion": [{ "y": -10, "opacity": 0 }, { "y": 2 }] },
    "tablet": { "form": { "padding": "20px" } },
    "mobile": { "form": { "padding": "16px", "gap": "12px" } },
    "dark": { "input:focus": { "borderColor": "#8ddccc" } }
  }
}
```

### 组件与状态

规则名由可选的弹窗名、组件名和可选的状态组成。比如 `input` 作用于所有弹窗的文本框，`bookmark.input:focus` 仅作用于书签编辑或添加时获得焦点的文本框。可用的弹窗名前缀有 `bookmark category sort settings site login logout unlock deleteBookmark deleteCategory copy`。

| 位置 | 组件名 |
|---|---|
| 弹窗面板、遮罩、表单、标题、标签、辅助文字、底部操作区 | `dialog backdrop form title label hint footer` |
| 输入、下拉、勾选框、开关所在行 | `input select checkbox toggle` |
| 普通按钮通用规则、关闭、主操作、取消、危险操作 | `button close primary cancel danger` |
| 排序行、主题选择和分类图标等选项、弹窗内 SVG | `row option icon` |
| 全局报错文字、独立错误提示、预览条及其按钮、独立设置入口 | `alert toast preview previewButton exit` |

全局项不加弹窗前缀。控件（上表第二、三行及 `row option previewButton exit`）支持 `:hover :focus :active :disabled :selected`，只在控件实际具备该状态时生效。颜色样本本身的按钮保留原色。成功提示由主题页面的 `.ls-toast` 和 `toast.html` 定制。

基础规则后依次应用 `tablet`（≤960px）、`mobile`（≤540px）和 `dark`。深色模式取自外观设置，`dark` 内也可写 `tablet`、`mobile`。选择器更具体的规则优先，建议在覆盖时沿用同一规则名。

### 支持的属性

除关键帧中的数字外，属性值均使用字符串。长度和时间使用带单位的整数。尺寸过大时会按可视区域收紧，弹窗可滚动。未知字段、越界数值和非法路径会在导入时报告具体位置。

| 适用范围 | 属性和取值 |
|---|---|
| 文字（除遮罩、图标、勾选框） | `fontFamily` 接受 `system-ui sans-serif serif monospace rounded` 或包内字体路径。另有 `fontSize` 12–24px、`fontWeight` 400 至 800 的整百值、`lineHeight` 1.2–1.9（一位小数）、`letterSpacing` 0–3px |
| `dialog` | `width` 300–960px，`image` 接受包内图片路径、双色线性渐变或 `none`，系统叠加面板底色保护文字 |
| `backdrop` | `background` 六位或八位十六进制颜色，`blur` 0–20px |
| 间距 | `form footer preview label` 可设置 `gap` 4–32px。`form preview toast alert` 可设置 `padding` 4–40px |
| 控件（除勾选框） | `height` 最小高度 32–64px，`paddingInline` 4–32px，`transition` 0–400ms |
| 上述控件及 `dialog preview toast alert` | `borderRadius` 0–40px、`borderWidth` 1–4px、`borderColor` 六位十六进制颜色、`borderStyle` 取 `solid dashed dotted double`。阴影 `boxShadow` 可设 `none` 或单层如 `0px 4px 12px #12345644`，支持可选的一位整数 px 扩散半径 |
| `primary cancel close input select row option exit previewButton` | `background` 六位十六进制颜色或示例格式的双色渐变，角度 0–360。系统自动选择黑字或白字，渐变两端须适合同一种字色 |
| `icon checkbox` | `size` 16–28px。图标可设 `strokeWidth` 1–3.5，步长 0.5。勾选框可设 `accentColor` 六位十六进制颜色 |
| `dialog preview toast exit` | `motion` 可用 `none fade rise slide zoom` 或自定义关键帧，`duration` 0–400ms，`easing` 可用 `linear ease ease-in ease-out ease-in-out` |

关键帧数组可写 1–6 帧，按时间等分。每帧可设 `x`、`y`（−32 至 32，单位为 px）、`scale`（0.85–1.05）、`opacity`（0–1）。末尾自动恢复正常位置和不透明度。点击遮罩、关闭、取消或按 Esc 时反向播放，遮罩同时淡出。弹窗默认使用 160ms 的轻微上移动效，可用 `motion: "none"` 关闭。提交和切换面板不等待动效。系统开启「减少动态效果」时关闭这些动效。

例如将 `"fontFamily": "assets/trail.woff2"` 和 `"image": "assets/evening.png"` 写进 `dialog`，并把对应文件放进 ZIP。登录、解锁、退出、删除确认、密码、关键操作和报错等文字保留系统字体。系统样式不接受任意 CSS 选择器、脚本、定位或隐藏控件的属性。`system` 中的字体和图片按路径去重后，展开总长度不超过 6 MiB。

## 导航选择

保留一个 `<ls-dock></ls-dock>` 即可启用系统导航。它默认固定在底部，包含外观设置。导航挂在主题根元素 `.ls-page` 下，标签的位置不影响挂载点。写成 `<ls-dock class="tools"></ls-dock>` 可给导航增加 `tools` 类。无需重复创建菜单或编写点击逻辑。

完全自定义导航时，去掉该标签，并在循环及条件外放置 `settings` 操作。示例导航如下。

```html
<nav class="flex flex-wrap gap-4">
  <ls-action name="all">全部</ls-action>
  <ls-action name="starred">星标</ls-action>
  <ls-action name="categories">跳转</ls-action>
  <ls-action name="sort">排序</ls-action>
  <ls-action name="add-bookmark">新增书签</ls-action>
  <ls-action name="add-category">新增分类</ls-action>
  <ls-action name="settings">外观设置</ls-action>
  <ls-action name="login">账户</ls-action>
</nav>
```

还支持 `search` 聚焦搜索框、`toggle-dark` 切换明暗模式、`add` 弹出新建菜单。首页操作可以包含普通元素、图标和条件内容。全局操作放在分组和分类目录外。账户按钮根据登录状态打开登录或退出对话框。新增操作始终受系统权限控制。

## 组件 HTML 模板

在主题的 ZIP 根目录添加 `components/`，只放需要改动的文件。每个文件是一个 HTML 片段。省略文件就沿用该组件的默认结构，已有 CSS 仍然生效。

| 可选文件 | 替换范围 |
| --- | --- |
| `components/dock.html` | `.ls-dock` 内部的按钮排列、分组、图标和文字 |
| `components/context-menu.html` | 页面、分类和书签右键菜单，也用于「···」按钮 |
| `components/category-menu.html` | 分类快速跳转菜单 |
| `components/sort-menu.html` | 排序菜单 |
| `components/add-menu.html` | 新建菜单 |
| `components/toast.html` | `.ls-toast` 内部的成功提示 |

模板与首页共用 `style.css`、Tailwind 类、站点名称和描述、时间占位符以及明暗模式等动态属性。组件内可用 `<ls-if name="admin">` 和 `<ls-if name="dark">`。所有插值只输出文本。系统负责外层容器、定位、焦点、键盘交互和操作权限。

### 导航模板

使用 `dock.html` 时，在 `index.html` 中保留一个 `<ls-dock></ls-dock>`。下例将操作分成两组。模板需提供一个不受条件限制的 `settings` 操作。没有列出的按钮不会自动补上。

```html
<div class="flex gap-1">
  <ls-action name="all"><ls-icon name="home"></ls-icon></ls-action>
  <ls-action name="starred"><ls-icon name="star"></ls-icon></ls-action>
  <ls-action name="categories"></ls-action>
</div>
<span class="ls-dock-divider"></span>
<div class="flex gap-1">
  <ls-action name="search"></ls-action>
  <ls-action name="sort"></ls-action>
  <ls-action name="toggle-dark"></ls-action>
  <ls-action name="settings"><ls-icon></ls-icon></ls-action>
</div>
```

- `ls-action` 会生成带有系统事件和可访问名称的按钮。在导航模板中留空时显示对应图标，在首页留空时显示操作名称，也可放入普通元素、`{{ action.label }}`、`ls-icon` 和 `ls-if`。按钮不能嵌套。显示较长文字时请给按钮设置合适的宽度。
- `ls-icon` 在按钮内可省略名称，自动跟随操作和登录、明暗状态。显式名称可以是任一导航操作名或 `home`、`star`、`check`。图标标签内部留空。
- 在操作内用 `<ls-if name="active">✓</ls-if>` 表示选中状态。需要时可使用 `data-active` 或 `aria-expanded` 设计样式。

### 菜单模板

四种菜单文件共用下列语法。每个文件必须有一个无名称的 `ls-menu-items` 作为剩余操作的入口。还可加具名循环，例如 `<ls-menu-items name="open copy">{{ item.label }}</ls-menu-items>`，按指定顺序把打开和复制操作放在同一组。操作名不能重复，当前不可用的操作不会显示。分组时原有分隔线不再生成，可在组之间添加 `<hr>`。所有循环须放在条件外，不能嵌套，内部必须保留不受条件限制的 `{{ item.label }}`。

```html
<header class="ls-menu-title">{{ menu.title }}</header>
<ls-menu-items class="gap-3">
  <ls-menu-icon></ls-menu-icon>
  <span class="ls-menu-label">{{ item.label }}</span>
  <ls-if name="has-count" class="ls-menu-count">{{ item.count }}</ls-if>
  <ls-if name="active" class="ml-auto">✓</ls-if>
  <ls-if name="danger" class="ml-auto">!</ls-if>
</ls-menu-items>
```

`{{ menu.title }}` 显示书签名、分类名或当前菜单标题。`ls-menu-items` 的类名会加到每个 `.ls-menu-item` 按钮上。`ls-menu-icon` 显示系统提供的图标。`item.count` 仅在分类跳转项中提供，计数为零时 `has-count` 依然成立。`active` 对应当前排序、星标、置顶或深色模式，`danger` 标记删除操作。

### 成功提示模板

`toast.html` 必须在条件外保留 `{{ toast.message }}`。提示的显示时长由系统控制。错误信息和确认弹窗仍在主页面中显示。

```html
<div class="flex items-center gap-2">
  <ls-icon name="check"></ls-icon>
  <strong>{{ toast.message }}</strong>
</div>
```

## 组件样式 API

在 `style.css` 中使用下表的选择器。默认样式位于 `@layer markdock`，普通 CSS 可以直接覆盖。菜单和提示在没有 `ls-dock` 时依然可用。模板中的 `ls-*` 标签与渲染后的 CSS 类名用途不同，请勿手写菜单节点。

| 选择器 | 用途 |
| --- | --- |
| `.ls-dock`、`.ls-dock-item`、`.ls-dock-divider` | 导航容器、按钮和分隔线 |
| `.ls-dock-icon`、`.ls-dock-label` | 图标和默认隐藏的文字。悬浮提示由按钮的 `::before` 显示 |
| `.ls-action` | 自定义 `ls-action` 按钮 |
| `.ls-context-menu` | 菜单容器，`data-target` 可为 `page`、`category`、`bookmark`、`categories`、`sort`、`add` |
| `.ls-menu-title`、`.ls-menu-divider` | 菜单标题和分隔线 |
| `.ls-menu-item`、`.ls-menu-icon`、`.ls-menu-label`、`.ls-menu-count` | 菜单按钮、图标、文字和分类计数 |
| `.ls-toast` | 复制、置顶、保存等操作的成功提示 |

导航和自定义操作按钮的 `data-action` 对应操作名。`data-active="true"` 表示当前筛选、非默认排序、深色模式或已登录，`aria-expanded="true"` 表示相应菜单已打开。`.ls-page` 提供 `data-admin`、`data-preview` 和 `data-dark`，取值为 `true` 或 `false`。

| 菜单类型 | 可出现的 `data-action` |
| --- | --- |
| 页面 | `add-bookmark`、`add-category`、`sort-categories`、`settings`、`site`、`toggle-dark`、`login` |
| 分类 | `toggle-category`、`sort-bookmarks`、`add-bookmark`、`sort-categories`、`edit`、`delete`、`login` |
| 书签 | `open`、`copy`、`pin`、`move-first`、`sort-bookmarks`、`star`、`edit`、`delete`、`login` |
| 分类跳转、排序、新建 | `jump`、`sort-default`、`sort-name`、`sort-latest`、`sort-categories`、`sort-pinned`、`add-bookmark`、`add-category`、`login` |

菜单操作由系统根据权限和目标生成。删除项带有 `data-danger="true"`，排序选项、置顶和星标提供 `data-active`。以下样式可直接加到最小主题中。

```css
.ls-page {
  --ls-surface: #eef6f3;
  --ls-text: #21433c;
  --ls-border: #b7d9ce;
  --ls-accent: #116957;
  --ls-danger: #ae2842;
  --ls-radius: 16px;
  --ls-shadow: 0 10px 30px #0b302329;
}
.ls-page[data-dark="true"] {
  --ls-surface: #13201e;
  --ls-text: #edf9f3;
  --ls-accent: #7edac1;
  --ls-danger: #ffaaba;
}
.ls-dock { border-radius: 28px }
.ls-dock-item[data-active="true"] { box-shadow: inset 0 -3px var(--ls-accent) }
.ls-dock-item[data-action="add"] { background: var(--ls-accent); color: var(--ls-surface) }
.ls-context-menu[data-target="bookmark"] { width: 240px }
.ls-menu-item[data-danger="true"] { font-weight: bold }
.ls-menu-item:focus-visible { outline: 2px solid var(--ls-accent); outline-offset: -2px }
[data-period="night"] .ls-toast { border-color: #8495ff }
```

请保留菜单的固定定位、可滚动高度和键盘焦点样式。系统根据触发位置、菜单大小和视口设置 `left`、`top`。避免给 `.ls-page` 添加会改变固定定位参照的 `transform`。导航移到顶部时，记得给页面留出空间。预览条的上下箭头可以切换位置。

预览条、独立设置入口、错误提示以及登录、解锁、设置和删除确认等弹窗仍由主页面渲染，主题 CSS 不会进入主页面。

## 数据和布局

| 模板标签 | 渲染结果与样式落点 |
|---|---|
| `ls-search` | `input[type="search"]`。`class` 加在输入框上。Ctrl / Cmd + K 聚焦，Esc 清空 |
| `ls-groups` | 每组一个 `section.ls-group`，置顶组在前。`class` 重复加到每一组。组内的列表容器由主题提供 |
| `ls-category` | 普通容器内的折叠按钮，类加在按钮上。`aria-expanded` 表示展开，默认管理按钮为 `.ls-group-menu` |
| `ls-bookmark` | 每项一个 `article`，类加到内部 `button.ls-open`。同级保留 `.ls-menu` 和可排序时的 `.grip`。折叠后不渲染卡片 |
| `ls-favicon` | 仅书签内。生成 `span` 包住 `.favicon` 或 `.initial`。不要自行请求图标 |
| `ls-if name="条件"` | 成立时生成 `span`，否则不输出。不支持逻辑运算，通过嵌套取交集 |
| `ls-action` / `ls-command` / `ls-button` | 全局操作 / 当前分类或书签的菜单命令 / 自定义脚本动作。三者都生成按钮，不能相互嵌套 |

### 文本字段与条件作用域

按所在位置选字段，写作 `{{ name }}`、`<ls-if name="starred">★</ls-if>`。下层继承上层上下文。未知文本字段通常显示为空，未知条件会拒绝导入。时间字段另见[动态主题 API](#动态主题-api)。

| 作用域 | 文本字段 | `ls-if` 条件 |
|---|---|---|
| 全页 | `site.name site.title site.description`（标题未设时取站点名）、`page.title page.query page.sort page.count`（排序文字、匹配数）、`total.bookmarks total.categories total.starred total.pinned`（可见总量） | `admin guest dark light preview pending searching idle descriptions has-pins has-bookmarks has-categories` |
| 筛选和排版 | 同全页 | `all filter-starred filter-category sort-default sort-name sort-latest sidebar grid list` |
| 分类目录或分组 | `name category.name category.symbol count index` | `selected empty-group first last`，分组另用 `pinned collapsed expanded draggable` |
| 书签 | `name bookmark.name bookmark.initial bookmark.access description index`；`category.name` 仍取所在组 | `starred locked private has-description first last`。`pinned` 判断所在组是否为置顶组 |
| 操作、菜单、提示 | `action.label` 在操作内，`menu.title` 在菜单内，`item.action item.label item.count` 在菜单循环内，`toast.message` 在成功提示内 | 操作或菜单项可用 `active`，菜单项另有 `danger has-count` |

- `bookmark.access` 的值为 `public`、`private` 或 `password`。`index` 从 1 开始，`first last` 跟随最近的分组、目录或书签循环。`idle` 表示搜索词为空，`pending` 表示有操作在进行。
- `descriptions` 取显示偏好。关闭描述时 `description` 为空。密码书签在地址不可用时只给出访问提示，不暴露真实描述或图标。用 `has-description` 控制真实描述的留白，`locked` 单独标出密码类型。
- 页面没有 `{{ url }}`、`{{ id }}` 或 `{{ favicon }}` 绑定。打开书签用系统生成的按钮，图标用 `ls-favicon`，站点标志用 `<ls-logo></ls-logo>`。

## 重排首页与状态

### 首页组件

首页保留原有的搜索、分类、书签循环入口。有对应文件时由组件模板接管内容，入口上的类仍分别应用到输入框、折叠按钮和打开按钮。下面每行列出的必需标签均须恰好出现一次，不能被条件包裹。操作按钮之间不能嵌套。`ls-input ls-favicon ls-logo ls-symbol ls-icon ls-command ls-menu-icon` 必须为空。

| 文件 | 必需标签 | 可选内容 |
|---|---|---|
| `components/search.html` | `ls-input` | `ls-clear` 有搜索词时才显示，点击后清空并聚焦 |
| `components/category.html` | `ls-toggle`、`ls-more` | 分类图标 `ls-symbol`、分类操作和统计 |
| `components/bookmark.html` | `ls-open`、`ls-more`、`ls-grip` | 书签图标 `ls-favicon`、状态和书签操作 |

例如在 `components/bookmark.html` 中将手柄放到最前面，把编辑放到独立区域。仅在当前用户具有对应权限时出现编辑按钮。系统负责实际拖拽和键盘操作，不能排序时手柄不生成。循环模板不能包含固定 id 或播放器。

```html
<ls-grip class="handle">⠿</ls-grip>
<ls-open>
  <ls-favicon></ls-favicon>
  <strong>{{ name }}</strong>
  <ls-if name="locked">需要密码</ls-if>
</ls-open>
<div class="tools">
  <ls-command name="edit"></ls-command>
  <ls-more>更多</ls-more>
</div>
```

首页用 `ls-logo` 显示系统提供的站点标志。用 `ls-categories` 独立遍历分类目录，目录包含当前用户可见的完整分类列表，不跟随搜索词缩减。目录里的 `ls-filter` 切换筛选，`ls-jump` 跳到对应分组，`ls-symbol` 显示图标。目录不能嵌套。以下片段可放在最小主题的 `main` 前。

```html
<aside>
  <ls-action name="all">全部 {{ total.bookmarks }}</ls-action>
  <ls-categories>
    <ls-filter><ls-symbol></ls-symbol>{{ name }} · {{ count }}</ls-filter>
    <ls-jump>定位</ls-jump>
  </ls-categories>
</aside>
```

下面两个文件分别替换默认搜索框和分类标题，可独立选用。模板内不要再重复 `ls-search` 或 `ls-category`。

**components/search.html**

```html
<div class="flex items-center gap-2">
  <ls-input class="min-w-0 flex-1"></ls-input>
  <ls-clear>清空</ls-clear>
</div>
```

**components/category.html**

```html
<div class="flex items-center gap-2">
  <ls-toggle><ls-symbol></ls-symbol> {{ name }} · {{ count }}</ls-toggle>
  <ls-if name="expanded">已展开</ls-if>
  <ls-more>管理</ls-more>
</div>
```

### 操作、数据和条件

- `ls-action` 还支持 `clear` 清空搜索、`sidebar` 切换侧栏、`layout` 切换网格和列表、`site` 站点设置、`sort-default sort-name sort-latest` 按默认顺序、名称或最新排序，以及 `sort-categories sort-pinned` 管理分类或置顶顺序。侧栏和布局按钮负责切换状态，实际排版由 CSS 决定。站点设置和管理排序仅向管理员显示。
- 首页只在 `ls-groups` 或 `ls-categories` 内使用分类命令。书签命令放入 `components/bookmark.html`。`ls-command` 必须为空，使用系统图标、操作名称和事件。书签可用 `open copy pin move-first sort-bookmarks star edit delete`。分类可用 `toggle-category add-bookmark sort-bookmarks sort-categories edit delete`。系统只渲染当前右键菜单中存在的操作。删除依然需要系统确认，密码书签仍需解锁。
- 字段和条件按[作用域表](#文本字段与条件作用域)选取。
- `.ls-page` 提供 `data-layout="grid|list"`、`data-filter="all|starred|category"`、`data-sort="default|name|latest"` 和布尔属性 `data-searching data-sidebar data-pending`，布尔值写成字符串 `true` 或 `false`。分组有 `data-pinned data-collapsed data-empty`，目录项有 `data-selected`。

### 状态模板

放在 ZIP 根目录的 `states/` 下。主题页模板与首页共用样式、时间和条件，支持 `ls-action`。缺少专用的无结果或无星标模板时，优先复用 `empty.html`，再回退系统提示。

| 文件 | 显示时机 |
|---|---|
| `empty.html` | 无可见分组 |
| `empty-group.html` | 空分类展开，可放 `<ls-command name="add-bookmark"></ls-command>` |
| `no-results.html` | 搜索没有匹配结果 |
| `no-starred.html` | 星标筛选为空 |
| `loading.html` | 已挂载的主题正等待业务请求或主题操作。首次解包前仍使用启动背景 |

## 系统布局插槽

系统布局只描述控件位置。这里的标签不接受 `class`。文件只接受空的 `<ls-slot name="字段名"></ls-slot>`、横向自适应的 `ls-row`、纵向的 `ls-stack`、带边框的 `ls-panel` 和空分隔线 `ls-rule`。至少一个插槽，行、栈和面板都要有子项。每份最多 40 个元素，容器嵌套最多 5 层。禁止加入任意文字、HTML、样式或事件。外观通过 `system` 配置。已有表单控件、焦点、错误信息和事件绑定均由系统提供。

例如在 `dialogs/bookmark.html` 中把分类、权限和密码放入同一个面板，描述放在面板下方。

```html
<ls-slot name="name"></ls-slot>
<ls-slot name="url"></ls-slot>
<ls-panel>
  <ls-row>
    <ls-slot name="category"></ls-slot>
    <ls-slot name="access"></ls-slot>
  </ls-row>
  <ls-slot name="password"></ls-slot>
</ls-panel>
<ls-slot name="description"></ls-slot>
```

每个字段只能出现一次。显式放置 `actions` 时要列齐其他业务字段，否则自动补齐的字段会排到它之后，导致导入失败。建议省略公共的 `header` 和 `actions`，系统会在首尾补齐。其余遗漏字段按默认顺序补在自定义内容之后。没有权限或条件不满足的控件保持隐藏。显式排版时，标题必须排第一，操作区必须排最后。设置和复制弹窗没有操作区。

| 文件 | 可排列字段 |
|---|---|
| `dialogs/bookmark.html` | `name url description category access password` |
| `dialogs/category.html` | `name symbol` |
| `dialogs/site.html` | `hint logo name title description` |
| `dialogs/settings.html` | `site themes files display colors descriptions dark` |
| `dialogs/sort.html` | `help items` |
| `dialogs/login.html`、`dialogs/unlock.html` | `hint password` |
| `dialogs/logout.html`、`dialogs/deleteCategory.html`、`dialogs/deleteBookmark.html` | `hint` |
| `dialogs/copy.html` | `url` |
| `states/preview.html` | `move name cancel apply`，取消必须在应用之前 |
| `states/error.html` | `message`，主页面独立错误提示 |

在 `dialogs/settings.html` 中，`themes` 控制主题库入口的位置，`files` 保留用于显示主题错误提示。主题列表、导入和脚本选项都在主题库内，由系统统一排版。

预览和错误布局同样留在主页面。模板不会得到密码、真实书签地址、确认文案的改写权或外部网络访问权。右上角的独立设置入口、键盘操作、菜单定位、拖拽容器和故障恢复由 MarkDock 维护。

## 动态主题 API

直接在 `index.html` 和 `style.css` 中引用。预览和应用时都会更新。时间来自访问者的本地时钟，时段按固定钟点划分，季节按北半球月份划分，不读取地理位置，也不计算实际日出日落。

### 文本占位符

放在普通元素的文本中，可以和站点名、书签字段混用。不要写到属性、样式或 需要由系统提供的按钮名称中。月、日、时、分、秒都会补足两位。

| 占位符 | 示例或含义 |
| --- | --- |
| `{{ time }}`、`{{ time.seconds }}`、`{{ time12 }}` | `14:05`、`14:05:09`、`02:05 PM` |
| `{{ hour }}`、`{{ hour12 }}`、`{{ minute }}`、`{{ second }}`、`{{ ampm }}` | `14`、`02`、`05`、`09`、`PM` |
| `{{ date }}`、`{{ weekday }}` | `2026-12-16`、`星期三` |
| `{{ year }}`、`{{ month }}`、`{{ day }}` | `2026`、`12`、`16` |
| `{{ period }}`、`{{ season }}` | 与下表中的时段、季节英文值相同 |
| `{{ greeting }}` | 早上好、下午好、晚上好、夜深了 |

### CSS 数据属性

系统将属性挂在模板外层的 `.ls-page`。在样式中写 `.ls-page[data-period="night"] .sky` 即可，无需在 HTML 里声明。要改变整页背景，给 `.ls-page` 设置 `min-height: 100dvh` 和背景色。数值属性使用十进制整数，不补零。

| 属性 | 可选值或范围 |
| --- | --- |
| `data-period` | `morning` 06:00–11:59，`afternoon` 12:00–17:59，`evening` 18:00–21:59，`night` 22:00–次日 05:59 |
| `data-season` | `spring` 3–5 月、`summer` 6–8 月、`autumn` 9–11 月、`winter` 12–次年 2 月 |
| `data-ampm` | `AM` 或 `PM` |
| `data-month`、`data-day`、`data-weekday` | 1–12、1–31、1（周一）至 7（周日） |
| `data-weekend` | 周六、周日为 `true`，其余为 `false` |
| `data-hour`、`data-minute`、`data-second` | 0–23、0–59、0–59 |
| `data-pointer-inside` | 主指针进入或操作主题时为 `true`，初始、离开或取消时为 `false` |
| `data-orientation` | 视口宽度大于高度为 `landscape`，否则为 `portrait` |
| `data-scrolled` | 页面向下滚动后为 `true`，顶部为 `false` |

### CSS 数值变量

以下变量从 `.ls-page` 向内继承，均为无单位数字。使用 `var(--变量名, 回退值)` 读取。像素值需乘以 `1px`，比例可乘以 `100%`。现有 `--accent` 和 `data-dark` 仍可使用。

| 变量 | 范围及单位 |
| --- | --- |
| `--year`、`--month`、`--day`、`--weekday` | 年、月、日、星期（周一为 1） |
| `--day-of-year`、`--days-in-month`、`--days-in-year` | 年内第几天（从 1 开始）、当月天数、当年天数，含闰日 |
| `--hour`、`--hour12`、`--minute`、`--second` | 0–23、1–12、0–59、0–59 |
| `--minute-progress`、`--hour-progress`、`--day-progress` | 当前分钟、小时、一天已过的比例。正午的 `--day-progress` 为 0.5 |
| `--week-progress`、`--month-progress`、`--year-progress` | 从周一、月初、年初的本地零点开始计算的比例 |
| `--viewport-width`、`--viewport-height` | 主题 iframe 的视口宽高，单位为 CSS 像素 |
| `--mouse-x`、`--mouse-y` | 主指针相对视口的横纵坐标，左上角为 0、0，右下角为 1、1 |
| `--mouse-x-px`、`--mouse-y-px` | 同一位置的视口像素坐标，不含页面滚动距离 |
| `--scroll-y`、`--scroll-max` | 页面当前和最大纵向滚动距离，单位为 CSS 像素 |
| `--scroll-progress` | 页面从顶部到最底部为 0–1，无滚动空间时为 0。独立滚动容器不计入 |

时间进度从 0 开始，小于 1，到达下一周期归零。按本地钟面计算，调整系统时间或进入夏令时会跟着跳变。使用秒或任一时间进度时每秒更新，其余时间字段按分钟更新。标签页隐藏时暂停时钟，重新可见时立即校时。

系统按 CSS 中的 `var(--...)` 和 `[data-...]` 引用提供数据。指针和滚动事件每帧最多更新一次。鼠标、触控笔和触屏共用主指针坐标，初始及离开后回到视口中心。建议用 `transform` 制作视差，避免用滚动进度改变页面高度。

### 动态示例

把下面的片段放在最小主题的搜索框前，样式追加到 `style.css`。光点在 06:00–18:00 从左向右划过，进度条跟随页面滚动。

```html
<header class="sky">
  <div class="sun"></div>
  <strong>{{ greeting }}，{{ site.name }}</strong>
  <p>{{ date }} · {{ weekday }} · {{ time.seconds }}</p>
</header>
```

```css
.sky {
  position: relative; overflow: hidden; padding: 5rem 1.5rem 1.5rem;
  color: white; background: linear-gradient(#304069, #15233f);
}
[data-period="morning"] .sky { background: linear-gradient(#e99768, #36466b) }
[data-period="afternoon"] .sky { background: linear-gradient(#449bd5, #203967) }
.sun {
  --path: clamp(0, (var(--day-progress, .5) - .25) * 2, 1);
  position: absolute; width: 24px; height: 24px; border-radius: 50%;
  left: calc((100% - 24px) * var(--path));
  top: calc(48px - sin(var(--path) * 180deg) * 36px);
  background: #ffe49a; box-shadow: 0 0 24px #ffd578;
}
[data-period="evening"] .sun, [data-period="night"] .sun { display: none }
.sky::after {
  content: ""; position: fixed; inset: 0 0 auto; height: 3px;
  background: var(--accent); transform-origin: left;
  transform: scaleX(var(--scroll-progress, 0)); pointer-events: none;
}
@media (prefers-reduced-motion: no-preference) {
  .sun { transform: translateX(calc((var(--mouse-x, .5) - .5) * 10px)) }
}
```

## 原生标签与本地媒体

下表适用于首页、组件与主题页状态模板。主页面的弹窗和状态布局仅使用系统插槽。

### 标签与属性

| 类型 | 允许标签 | 专用属性 |
| --- | --- | --- |
| 基础结构与文字 | `div main header footer section nav aside h1 h2 h3 p span strong em small b i ul li br hr` | 除 `br hr` 外可作脚本文本目标 |
| 结构 | `article address figure figcaption h4 h5 h6 ol dl dt dd blockquote` | `ol` 支持 `start reversed` |
| 文本 | `pre code kbd samp sub sup mark del ins abbr time q cite u s wbr ruby rt bdi bdo` | `time` 支持 `datetime` |
| 折叠 | `details summary` | `details` 支持 `open`，第一个子元素须为 `summary` |
| 数值 | `progress meter` | `value max`，`meter` 还支持 `min low high optimum` |
| 表格 | `table caption thead tbody tfoot tr th td` | 单元格支持 `colspan rowspan`，表头还支持 `scope` |
| 图片 | `img` | `src alt width height loading decoding` |
| 媒体 | `video audio` | `src controls muted loop preload`，视频还支持 `poster width height autoplay playsinline` |

普通 HTML 元素可写 `class id title lang dir aria-label aria-hidden data-*`，属性值是静态文本。自定义 `id` 必须以英文字母开头，后续仅用英文字母、数字、下划线或短横线，最长 64 个字符。首页和组件之间不可重名，保留 `group-` 和 `ls-` 前缀。循环内请改用类名。`data-` 后缀匹配 `^[a-z][a-z0-9-]{0,47}$`。宽高、跨行与跨列用 1–99999 的整数，百分比写到 CSS。布尔属性只在真时写出，关闭时省略。`dir` 取 `ltr rtl auto`，`aria-hidden` 取 `true false`，`loading` 取 `eager lazy`，`decoding` 取 `auto sync async`，`preload` 取 `none metadata auto`，`scope` 取 `row col rowgroup colgroup`。

`style` 支持自定义变量和下列属性的简单值，如 `#b3f3e0`、`0.8`、`12rem`。函数、关键帧和资源引用请放到 `style.css`。不要把系统操作、搜索或循环放进折叠面板、进度条或媒体后备内容，也不要在按钮内嵌套折叠面板。

- 颜色与排版可用 `color background-color opacity font-size font-weight line-height letter-spacing text-align text-shadow`。
- 布局可用 `width height min-width min-height max-width max-height aspect-ratio object-fit object-position margin padding gap border border-radius box-shadow grid-column grid-row flex align-self justify-self`。
- 动效时间可用 `animation-delay animation-duration transition-duration`。

可将下例直接放在最小主题的搜索框前。

```html
<details id="shortcuts" data-tone="jade" style="--hint: #298267">
  <summary>快捷键</summary>
  <p>按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 搜索书签。</p>
  <p>本地时间 <time>{{ time.seconds }}</time></p>
</details>
```

### 图片和静态 SVG

图片和视频封面支持 PNG、JPG、JPEG、WebP、AVIF、GIF 和 SVG。所有模板统一写 `assets/文件名` 或 `./assets/文件名`。装饰图片请用空的 `alt`。下例的 `img` 需要自备 `assets/pack.png`，内联 SVG 可单独使用。

```html
<img src="assets/pack.png" width="48" height="48" alt="背包" decoding="async">
<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
  <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/>
  <path d="M8 12l3 3 5-6" stroke="currentColor" stroke-width="2"/>
</svg>
```

内联 SVG 和包内 `.svg` 文件都允许 `svg g path circle ellipse rect line polyline polygon title desc defs linearGradient radialGradient stop`。可用几何属性、`viewBox`、`transform`、填色、描边、透明度和渐变，`fill`、`stroke` 可用 `url(#渐变ID)`。内联图形用类名配合主题 CSS。请去掉编辑器元数据、内嵌样式、动画、链接、`use`、`foreignObject` 和外部引用。每份 SVG 文件最多 200 个元素、20 层嵌套。

SVG 属性仅用 `class id aria-label aria-hidden viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy r rx ry fx fy d points pathLength transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit opacity color vector-effect shape-rendering gradientUnits gradientTransform offset stop-color stop-opacity`。根 `svg` 允许标准 `xmlns`，至少包含一个图形元素。循环内不要用固定渐变 ID。

CSS 支持本地图片和 WOFF2、WOFF、TTF、OTF 字体。多倍图使用下面的写法，候选项必须是包内 `url()` 加倍率。

```css
.badge { background-image: image-set(url(assets/badge.png) 1x, url(assets/badge-hd.webp) 2x) }
[data-tone="jade"] summary { color: var(--hint) }
```

### 视频壁纸与音频

将视频放在首页分组外，准备同尺寸比例的封面。下面的 CSS 让背景留在页面内容后方，不拦截鼠标和触屏操作。

```html
<video class="wallpaper" src="assets/sky.webm" poster="assets/sky.webp"
       autoplay muted loop playsinline aria-hidden="true"></video>
```

```css
.ls-page { isolation: isolate; min-height: 100dvh }
.wallpaper { position: fixed; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -1; pointer-events: none }
```

- 视频支持 MP4、WebM。自动播放须写 `muted`。系统开启减少动态效果时不自动播放，无控件的壁纸只显示封面。实际播放取决于浏览器的解码和播放策略。
- 音频支持 MP3、OGG、WAV，必须提供手动控件，例如 `<audio src="assets/music.mp3" controls preload="none"></audio>`。音频不能自动播放。
- 直接写 `src`，不要放 `source` 等子元素。播放器不能放入分组、菜单项循环、操作按钮或 `summary` 内。切换主题或关闭预览时，卸载的播放器会释放媒体地址。

## JavaScript 沙盒

**专注计数** · 在[最小主题](#最小主题)的基础上，将 `theme.json` 改为下面的内容，并在 ZIP 根目录添加 UTF-8 编码的 `theme.js`。脚本声明与文件必须同时提供或同时省略。入口固定为 `theme.js`。`permissions` 可省略，默认空数组。只申请需要的权限，未知或重复权限会导致导入失败。`script` 只接受 `entry permissions fps`。`fps` 仅在声明 `canvas` 权限时可写。

```json
{
  "apiVersion": 3,
  "name": "青瓷 · 专注计数",
  "script": {
    "entry": "theme.js",
    "permissions": ["events", "ui", "storage", "bookmarks", "appearance"]
  }
}
```

在 `index.html` 的标题下方加入以下片段。停用脚本时保留原始文字，脚本按钮自动禁用。

```html
<section class="focus">
  <span data-theme-id="summary">专注计数</span>
  <ls-button name="add">完成一次</ls-button>
  <ls-button name="reset">清零</ls-button>
</section>
```

将下面的代码保存为 `theme.js`。点击「完成一次」会改变计数和进度条。应用后刷新可恢复次数。

```js
const { on, ui, state, storage, bookmarks } = MarkDock
function render() {
  const n = state.get("count")
  ui.setText("summary", "专注 " + n + " 次 · " + bookmarks.count() + " 枚书签")
  MarkDock.style.set("--theme-progress", Math.min(n * 25, 100) + "%")
}
function save(n) {
  state.set("count", n)
  storage.set("count", n)
}
state.subscribe("count", render)
on("ready", () => {
  state.set("count", storage.get("count") ?? 0)
  MarkDock.style.set("--theme-ink", MarkDock.appearance.accent)
})
on("appearance", value => MarkDock.style.set("--theme-ink", value.accent))
on("bookmarks", render)
on("action:add", () => save(state.get("count") + 1))
on("action:reset", () => save(0))
```

在 `style.css` 末尾追加样式。

```css
.focus {
  display: flex; align-items: center; flex-wrap: wrap; gap: 12px;
  margin-top: 24px; padding-bottom: 14px;
  background: linear-gradient(var(--theme-ink), var(--theme-ink))
    left bottom / var(--theme-progress, 0%) 3px no-repeat;
}
.focus span { margin-right: auto }
.focus button { border: 1px solid currentColor; border-radius: 8px; padding: 6px 12px }
.focus button:disabled { opacity: .5 }
.ls-page[data-theme-count="4"] .focus span { font-weight: bold }
```

### MarkDock API

`theme.js` 在 QuickJS 中直接读取全局 `MarkDock`。下表省略 `MarkDock.` 前缀。可用标准语言对象，如 `Date Math JSON Map Set Promise`。没有 `window document fetch Image localStorage matchMedia` 或 Node 模块。未授权的功能对象不会注入，`settings` 仅在有设置项时使用。`console.log("文字")` 是独立全局函数。

```text
入口与本地模块 → ready → 当前批次提交 → 等待事件 → 回调与微任务 → 提交
                                         ↑                    │
                                         └────────────────────┘
隐藏 → suspend → 暂停时钟、帧和定时器 → resume
停止或异常 → 移除动态控件和画布，清除覆盖，恢复原始模板
```

**事件签名**　`on(name, fn)`、`once(name, fn)` 都返回无参数退订函数。`off(name, fn)` 移除用 `on` 注册的同一函数，`once` 提前取消用返回值。`events.on/once/off` 同理。所有回调只接收一个值，生命周期事件没有数据。初始化时直接读当前快照，后续监听变化。

| 事件名 | 回调参数 | 所需权限 |
|---|---|---|
| `ready suspend resume dispose` | 无 | 无 |
| `action:next`（后缀为按钮名） | 字符串 `"next"` | `events` |
| `time` | 本地时钟的 Unix 时间戳，毫秒 | `events` |
| `viewport` | `{width, height, scrollY}`，数值，CSS 像素 | `events` |
| `pointermove` | `{x, y, clientX, clientY}`，前两个为比例，后两个为像素 | `events` |
| `appearance` | `{dark: boolean, accent: string, layout: "grid" 或 "list"}` | `appearance` |
| `bookmarks` | `{bookmarks, categories, starred, pinned}`，四个整数 | `bookmarks` |

自定义事件使用 `on("refresh", fn)` 和 `await MarkDock.events.emit("refresh", value)`。按注册顺序等待各回调，只在当前脚本内部传值。名称遵守下文键名规则，禁止使用上表事件名和 `frame canvas timer settings`，不能模拟按钮、媒体手势或系统操作。

| 权限 | 接口与事件 |
|---|---|
| 无需声明 | `ready` 在入口和微任务执行完后触发。页面隐藏、恢复时触发 `suspend`、`resume`。切换或停用时空闲脚本收到 `dispose`，回调输出会被丢弃。超时或正在执行时可直接终止，不要依赖销毁回调保存数据。 |
| 无需声明 | `state.get(key)`、`state.set(key, value)`、`state.subscribe(key, fn)`。未设置时读取为 `undefined`。订阅返回退订函数。值为字符串、有限数字或布尔值，设为 `null` 删除。值变化时同步把新值（删除为 `null`）传给订阅者，并在本批次成功后写到 `.ls-page` 的 `data-theme-键名`。状态只保留到本次会话结束。 |
| `events` | `<ls-button name="add">完成一次</ls-button>` 生成普通按钮，点击或键盘激活时派发 `action:add`。按钮必须提供文字，不得嵌套系统操作。 |
| `events` | `pointermove` 带有主题视口内的归一化坐标 `x y`（0–1）和像素坐标 `clientX clientY`。`MarkDock.viewport` 和 `viewport` 事件提供 `width height scrollY`。指针和视口变化按帧合并。`time` 在订阅后和每秒发送毫秒时间戳，隐藏时暂停。 |
| `ui` | `ui.setText(id, text)` 只输出文本，别名为 `text.set`。`ui.addClass(id, name)`、`ui.removeClass(id, name)`、`ui.toggle(id, name, enabled)` 更新普通类，保留 `ls-` 和 `md-` 前缀。 |
| `ui` | `style.set("--theme-x", 10)` 设置主题根变量，`ui.setStyle(id, "--theme-x", 10)` 设置元素变量。仅接受 `--theme-` 前缀和简单值，如数字、百分比、十六进制颜色或长度。传入 `null` 移除覆盖。复杂表达式放到样式表中。 |
| `events` | `MarkDock.timer` 和全局 `setTimeout`、`setInterval`、`clearTimeout`、`clearInterval`。 |
| `ui` | `ui.create(parent, id, tag, text)` 与 `ui.remove(id)`。动态按钮还需 `events`。 |
| `ui` 或 `canvas` | `MarkDock.animation`、`requestAnimationFrame` 和 `cancelAnimationFrame`。 |
| `media` | `MarkDock.audio`、`MarkDock.video` 控制包内播放器。播放还需 `events` 和用户操作。 |
| `appearance` | `MarkDock.appearance` 和 `appearance` 事件提供用户偏好 `dark accent layout`。 |
| `canvas` | [Canvas 2D 绘图](#canvas-2d-绘图)、包内图片和动画帧。画布指针事件还需 `events`。 |
| `bookmarks` | `bookmarks.count()` 和 `bookmarks.categories()` 返回当前权限下的数量。`bookmarks.stats()` 和 `bookmarks` 事件提供 `bookmarks categories starred pinned` 四个总数，不受搜索影响。不提供名称、网址、分类明细、搜索词或写操作。 |
| `storage` | `storage.get(key)`、`storage.set(key, value)`、`storage.remove(key)`、`storage.clear()` 同步读写本主题的 JSON 副本，缺失值为 `undefined`。每批成功后由宿主保存。最多 128 个键、256 KiB UTF-8 JSON，每秒最多 10 批写入。 |

脚本的状态键、存储键、按钮名、目标名、自定义事件及动态类名使用小写字母开头的 1–48 位小写字母、数字和连字符。用唯一的 `data-theme-id` 标记只含文本的基础标签（见[允许标签表](#标签与属性)），例如 `span`、`p`、`div`。按钮和目标可放在首页、搜索、导航、空状态、无结果、无星标、加载模板中，不能放在循环、系统操作或菜单中。脚本无法访问 DOM、宿主表单、浏览器存储、网络或后端接口。

| HTML 绑定 | 脚本 | CSS 落点 |
|---|---|---|
| `<ls-button name="flip">翻面</ls-button>` | `on("action:flip", fn)` | `button[data-theme-action="flip"]`，未启用时 `:disabled` |
| `<span data-theme-id="face">正面</span>` | `ui.setText("face", "背面")` | `[data-theme-id="face"]` |
| 无需标签 | `state.set("side", "back")` | `.ls-page[data-theme-side="back"]` |
| 无需标签 | `style.set("--theme-x", 8)` | `transform: translateX(calc(var(--theme-x, 0) * 1px))` |
| `<audio id="song" controls src="assets/song.ogg"></audio>` | 真实按钮回调中 `audio.play("song")` | `#song` |

`ls-button` 的 `name` 不能直接作为 `ui.setText` 的目标。需要切换按钮文字时，用状态属性配合 CSS 显隐两段文本，或创建动态按钮。动态类只写简单名称，样式在 CSS 中预先定义。变量后缀与状态键遵守 `^[a-z][a-z0-9-]{0,47}$`，变量值只允许英文字母、数字、下划线、空格和 `# . % + / -`，禁止 `/*`。

### 自定义设置与本地模块

设置项仅支持 `switch slider color`。在脚本主题清单顶层声明 `settings`，用户可在「外观设置 → 主题库 → 主题自定义设置」中调整、恢复默认。系统负责存储，脚本只读，无需申请 `storage`。预览时可从主题的设置入口打开面板，取消会丢弃改动，应用后按完整 ZIP 的 SHA-256 在本机保存。设置与脚本写入的数据分别保存，`storage.clear()` 不会清空用户偏好。

```json
{
  "apiVersion": 3,
  "name": "星光计数",
  "script": { "entry": "theme.js", "permissions": ["ui", "events"] },
  "settings": [
    { "key": "show", "type": "switch", "label": "显示星星", "default": true },
    { "key": "count", "type": "slider", "label": "星星数量", "min": 1, "max": 10, "default": 3 },
    { "key": "color", "type": "color", "label": "星星颜色", "default": "#ffd166" }
  ]
}
```

在最小主题的标题下添加 `<div data-theme-id="sky" class="sky">星光</div>`。在 `style.css` 加入 `.sky { color: var(--theme-star, currentColor) }`。创建以下两个文件。

**scripts/stars.js**

```js
export function stars(count) {
  return "★".repeat(count)
}
```

**theme.js**

```js
import { stars } from "./scripts/stars.js"
const { settings, ui } = MarkDock
function render() {
  ui.setText("sky", settings.get("show") ? stars(settings.get("count")) : "")
  ui.setStyle("sky", "--theme-star", settings.get("color"))
}
render()
for (const key of ["show", "count", "color"]) settings.onChange(key, render)
ui.create("sky", "wave", "button", "闪一下")
MarkDock.on("action:wave", () => {
  ui.setText("wave", "✨")
  setTimeout(() => ui.setText("wave", "闪一下"), 600)
})
```

- 最多 24 项。键名唯一，标签最长 40，默认值必须符合类型。开关用布尔值，颜色用六位十六进制。滑块要求 `-1000000 ≤ min < max ≤ 1000000`，`step` 默认 1，范围 0.0001 到 `max - min`，最多 100,000 步。默认值从 `min` 起按步长递增且不超过 `max`。只接受示例字段和滑块可选的 `step`。
- `settings.get(key)` 读取当前值，未知键返回 `undefined`。`settings.onChange(key, fn)` 以新值调用，返回退订函数。快速调整会合并，回调执行前已更新整份设置。
- 入口始终是 `theme.js`。ZIP 含本地模块时入口按 ES 模块执行，否则沿用单文件脚本模式。入口用 `./scripts/stars.js`，模块之间用 `./stars.js`。文件名主体限 1–64 位英文字母、数字、下划线或短横线。最多 16 个模块，单个 64 KiB，模块合计 256 KiB。禁止子目录、上级路径、宿主包和远程地址。

### 动态元素、定时器与音视频

- `ui.create` 在已声明的普通 `data-theme-id` 下追加纯文本子元素，支持 `span`、`small`、`strong` 和 `button`。动态元素自动获得 `data-theme-id`，按钮另有 `data-theme-action`。动态 ID 唯一，不能与静态目标重名。最多同时 64 个，不可嵌套。按钮须有文字，激活后触发 `action:动态ID`。用现有文本、类和变量接口更新，`ui.remove` 仅删除动态元素。停用或异常后恢复静态模板。
- `setTimeout(fn, ms, ...args)` 和 `setInterval(fn, ms, ...args)` 返回数字 ID，分别用 `clearTimeout(id)` 和 `clearInterval(id)` 取消。`fn` 接收传入的额外参数。最多同时 32 个，延迟限制在 16 毫秒至 24 小时。页面隐藏时暂停，恢复后过期的周期任务只执行一次。不要在事件中等待依赖下一次定时器的 Promise。
- `MarkDock.animation.requestFrame(fn)` 与 `cancelFrame(id)` 对应全局动画帧函数。`const cancel = MarkDock.animation.tween(800, p => MarkDock.style.set("--theme-progress", p))` 从首帧开始，在 800 毫秒内把进度从 0 推进到 1，调用 `cancel()` 可提前结束。时长大于 0 且不超过 60 秒。仅有 `ui` 权限时上限为 30 FPS。
- 给主题内的原生播放器声明小写普通 `id`，如 `<audio id="song" src="assets/song.mp3" controls></audio>`。搭配 `<ls-button name="play">播放</ls-button>`，用 `MarkDock.on("action:play", () => MarkDock.audio.play("song"))` 播放。同样支持 `pause(id)`、`seek(id, 秒数)`（0–86400，需已加载时长）、`setVolume(id, 音量)`（0–1）。视频用 `MarkDock.video`，接口相同。脚本不能替换源或取消静音。播放和提高音量仅限真实按钮激活后一秒内的对应回调，每次最多启动一个播放器。浏览器仍可拒绝播放。

### 主题开发者工具

进入「外观设置 → 主题库 → 主题开发者工具」可查看 QuickJS 状态、最近一秒完成的动画帧、JS 内存采样、脚本存储用量、定时器、画布、模块数量和本次日志。异常时显示出错阶段或事件名。「停止脚本」只停止当前会话，「重启脚本」会新建虚拟机，清空运行状态与日志。全局关闭脚本时需先开启才能重启。

### Canvas 2D 绘图

在清单的 `script.permissions` 中加入 `"canvas"`。需要鼠标、触控笔或触摸时再加入 `"events"`。在 `index.html` 放置空标签，用 `style.css` 控制显示大小，例如 `.sky { display: block; width: 100%; height: auto }`。纯背景层可以加 `pointer-events: none`，避免挡住操作。

```html
<ls-canvas name="sky" class="sky" width="960" height="240"></ls-canvas>
```

下面的 `theme.js` 只运行 3 秒。按下画布可以移动光点并重新播放。

```js
const sky = MarkDock.canvas.get("sky")
const ctx = sky.getContext("2d")
let x = sky.width / 2, y = sky.height / 2
let start, frame
function draw(time) {
  start ??= time
  const t = (time - start) / 1000
  ctx.clearRect(0, 0, sky.width, sky.height)
  ctx.fillStyle = "#247c72"
  ctx.beginPath()
  ctx.arc(x, y, 15 + 5 * Math.cos(t * Math.PI * 2), 0, Math.PI * 2)
  ctx.fill()
  if (t < 3) frame = requestAnimationFrame(draw)
}
frame = requestAnimationFrame(draw)
sky.on?.("pointerdown", point => {
  cancelAnimationFrame(frame)
  x = point.x
  y = point.y
  start = undefined
  frame = requestAnimationFrame(draw)
})
```

- 画布仅放在首页固定区域，不能放入条件、循环、按钮或组件模板。名称遵守脚本键名规则，全页唯一。`data-theme-canvas` 由系统生成。
- `MarkDock.canvas.get(name)` 找不到时返回 `undefined`。每个画布提供只读的 `layer`、`width`、`height` 和独立的 `getContext("2d")`，其他上下文类型返回 `null`。像素、路径和样式会跨帧保留。每条新路径都应从 `beginPath()` 开始。
- `requestAnimationFrame(fn)` 返回可取消的编号，回调接收以毫秒为单位的帧时间。一次请求只执行一次，继续播放需再次请求。隐藏时暂停，恢复后时间可能跳变，物理动画应限制步长。每次最多等待 32 个回调。
- 声明 `events` 后，局部画布可用 `canvas.on(type, fn)`，返回退订函数。支持 `pointerdown`、`pointermove`、`pointerup`、`pointercancel`、`pointerleave`。只发送主指针的 `type pointerType buttons x y`，其中 `x y` 使用画布绘图坐标。移动按帧合并。`pointerType` 为 `mouse pen touch` 之一，`buttons` 为按键位掩码。交互画布用等比缩放，避免 `object-fit: cover` 裁切造成坐标偏移。留白和边框加在外层容器。

#### 组合全屏和局部画布

| `layer` | 显示位置 | 常见用途 |
|---|---|---|
| `background` | 固定在主题 iframe 下方，铺满视口 | 星空、动态壁纸 |
| `inline`（默认） | 位于模板中的声明位置，默认 300 × 150，可用 CSS 缩放 | 可点击的图表、卡片动画 |
| `foreground` | 固定在主题 iframe 上方，低于宿主的预览条、设置和弹窗 | 飘雪、指针光晕 |

例如，在首页中同时声明三层。全屏画布不占用文档布局，同一层中后声明的画布叠在前面。主题的类名和 CSS 只作用于 iframe 内部。

```html
<ls-canvas name="night" layer="background"></ls-canvas>
<ls-canvas name="dial" width="96" height="96"></ls-canvas>
<ls-canvas name="glow" layer="foreground"></ls-canvas>
```

在 `theme.json` 中为 `script` 配置 `{ "entry": "theme.js", "permissions": ["canvas", "events"], "fps": 60 }`。可选的 `fps` 限定为 30 或 60，默认 30，用户偏好减少动态效果时上限为 30。脚本和绘制耗时会影响实际帧率，宿主会等待上一批完成并合并积压帧。

让 `html`、`body` 和需要透出背景的区域保持透明。背景图层就绪后，宿主会给 `.ls-page` 添加 `data-canvas-background`，可用它切换静态底色。

```css
html, body { background: transparent }
.ls-page { min-height: 100dvh; color: white }
.ls-page:not([data-canvas-background]) { background: #102341 }
```

全屏画布不拦截点击或触摸，也不提供 `canvas.on`。使用 `MarkDock.on("pointermove", ...)` 的归一化坐标绘制跟随效果。下面的示例只在指针移动或视口变化时重绘。

```js
const night = MarkDock.canvas.get("night")
const dial = MarkDock.canvas.get("dial")
const glow = MarkDock.canvas.get("glow")
let x = 0.5, y = 0.5
function paintGlow() {
  const ctx = glow.getContext("2d")
  ctx.clearRect(0, 0, glow.width, glow.height)
  ctx.fillStyle = "#92cdff55"
  ctx.beginPath()
  ctx.arc(x * glow.width, y * glow.height, 22, 0, 2 * Math.PI)
  ctx.fill()
}
function paintSky() {
  const ctx = night.getContext("2d")
  const sky = ctx.createLinearGradient(0, 0, 0, night.height)
  sky.addColorStop(0, "#102341")
  sky.addColorStop(1, "#235c72")
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, night.width, night.height)
  paintGlow()
}
paintSky()
MarkDock.on("viewport", paintSky)
MarkDock.on("pointermove", p => { x = p.x; y = p.y; paintGlow() })
const ink = dial.getContext("2d")
ink.strokeStyle = "#fff"
ink.beginPath()
ink.arc(48, 48, 44, 0, 2 * Math.PI)
ink.stroke()
dial.on("pointerdown", p => { ink.fillStyle = "#fff"; ink.fillRect(p.x, p.y, 3, 3) })
```

全屏画布的 `width` 和 `height` 可以同时指定，绘图像素数固定，显示时拉伸到整个视口。同时省略时按以下规则分配。

- 有 `events` 权限时，按视口尺寸和设备像素比计算。窗口或像素比变化时，宿主会在 `viewport` 回调前更新尺寸。绘图尺寸实际改变的画布会清空像素、路径、样式和保存栈，请重新绘制。仅滚动时保留绘图状态。
- 没有 `events` 权限时，以固定 1280 × 720 为目标，避免通过画布尺寸读取视口信息。
- 先扣除固定画布占用的像素，再将剩余额度平分给自动尺寸的画布，必要时等比降低分辨率。绘制时请读取当前的 `canvas.width` 和 `canvas.height`。

#### 绘图接口与限制

**调用签名**　下列方法在 `canvas.getContext("2d")` 返回的对象上调用。`?` 代表可省略的尾参数。除颜色、文本、路径和布尔量外参数均为有限数字。`ctx.canvas` 指回画布。省略可选参数时直接减少实参数量。

```text
save()   restore()   beginPath()   closePath()   fill()   stroke()
clearRect(x,y,w,h)   fillRect(x,y,w,h)   strokeRect(x,y,w,h)   rect(x,y,w,h)
moveTo(x,y)   lineTo(x,y)   quadraticCurveTo(cx,cy,x,y)
bezierCurveTo(cx1,cy1,cx2,cy2,x,y)   arcTo(x1,y1,x2,y2,r)
arc(x,y,r,start,end,counterclockwise?)
ellipse(x,y,rx,ry,rotation,start,end,counterclockwise?)
translate(x,y)   rotate(angle)   scale(x,y)
transform(a,b,c,d,e,f)   setTransform(a,b,c,d,e,f)   resetTransform()
createLinearGradient(x0,y0,x1,y1)   createRadialGradient(x0,y0,r0,x1,y1,r1)
fillText(text,x,y,maxWidth?)   strokeText(text,x,y,maxWidth?)
drawImage(path,x,y)   drawImage(path,x,y,w,h)
drawImage(path,sx,sy,sw,sh,x,y,w,h)
```

- `counterclockwise` 和 `imageSmoothingEnabled` 用布尔值。`globalAlpha` 取 0–1。`lineCap` 取 `butt round square`，`lineJoin` 取 `round bevel miter`。
- `textAlign` 取 `left right center start end`，`textBaseline` 取 `top hanging middle alphabetic ideographic bottom`。`font` 依次写可选 `italic`、可选 `bold` 或整百字重（100–900）、整数 px 字号、英文字体名，最长 96 字符。颜色最长 80 字符，不能传 CSS 变量。图片路径以 `assets/` 开头，最长 128 字符。
- 不支持 `measureText clip roundRect setLineDash globalCompositeOperation`、像素读写和原生图像对象。圆角用 `arcTo` 或二次曲线，排版用 HTML 或 `fillText` 的最大宽度。

| 2D 接口 | 支持范围 |
|---|---|
| 形状与路径 | `clearRect fillRect strokeRect beginPath closePath moveTo lineTo rect arc arcTo ellipse quadraticCurveTo bezierCurveTo fill stroke`，角度用弧度 |
| 样式 | `fillStyle strokeStyle globalAlpha lineWidth lineCap lineJoin shadowColor shadowBlur shadowOffsetX shadowOffsetY`。颜色使用十六进制、英文颜色名或常规 RGB、HSL 数字形式。线宽 0.001–256，阴影模糊 0–32，偏移 ±256 |
| 渐变 | `createLinearGradient`、`createRadialGradient`，用 `addColorStop(位置, 颜色)` 添加最多 16 个色标。位置 0–1。先配色再赋给填充或描边样式，修改后重新赋值 |
| 状态与变换 | `save restore translate rotate scale transform setTransform resetTransform`。栈深 16，变换矩阵前四项绝对值不超过 128，平移分量不超过 65536 |
| 文字 | `fillText strokeText font textAlign textBaseline`。每次最多 256 个 UTF-16 码元。使用系统字体，字号 1–256px，例如 `bold 18px sans-serif` |
| 图片 | `drawImage` 的第一个参数是包内 PNG、JPEG 或静态 WebP 路径。支持原尺寸、缩放与裁切三种形式。例如 `ctx.drawImage("assets/bird.png", i * 32, 0, 32, 32, x, y, 64, 64)` 可播放精灵图。像素风可设 `imageSmoothingEnabled = false` |

局部画布在禁脚本 iframe 内用带有 `data-theme-canvas` 的 `img` 显示，仅更新发生绘制的图层。建议缩小频繁重绘的局部画布。脚本只提交白名单指令，不能读取像素、导出画布、获取真实上下文或请求外部图片。浏览器缺少所需的离屏画布或转移能力、脚本关闭或异常时移除画布，请保留静态背景和导航。

- 最多 4 张画布，单边 1–4096，合计最多 4,194,304 像素。图片按首次使用解码，每个会话最多 16 张，单边不超过 4096，另有合计 4,194,304 像素的解码额度。
- 一次初始化或事件的所有画布合计最多 1024 条指令（含属性赋值），其中实际绘制或清除最多 256 次。数值参数范围 ±32768，半径不能为负。单条路径最多 1024 段，重复填充、描边累计最多 4096 段。矩形和图片按缩放面积估算，每批最多 33,554,432 像素。

### 预览与资源限制

「外观设置 → 主题库 → 启用主题脚本」默认开启，设置保存在当前浏览器，适用于所有主题。关闭后立即撤销脚本对界面的修改。重新打开会重新初始化。无脚本或已停用时不创建 Worker。预览与应用共用一次会话。预览只在内存中写入，取消即丢弃，应用后才持久化。存储按完整 ZIP 的 SHA-256 隔离，同名包和重新打包后字节不同的版本不会共用数据。

- 入口脚本上限 64 KiB，QuickJS 堆上限 16 MiB，栈上限 256 KiB。引擎加载另限 10 秒，初始化执行预算 500 毫秒，单次事件 30 毫秒。宿主额外留出 250 毫秒后强制终止无响应的 Worker。
- 每批最多处理 1024 个微任务、64 次界面或状态变更。入口最后表达式及事件回调返回的 Promise 必须在本批次内成功完成。每个会话最多修改 256 个不同字段。状态字符串最长 256 个 UTF-16 码元，文本 2048 个，变量值 128 个。
- `console.log` 只读取第一个字符串参数，控制台前缀为 `[MarkDock theme.js]`。每次会话最多 16 条，每条最多 256 个 UTF-16 码元，超长或非字符串参数会被忽略。
- 包结构或权限声明无效时拒绝导入。脚本语法错误、运行失败、超时或浏览器不支持 Worker / WASM 时保留静态页面，预览条或外观设置会提示原因。可用 `/?safe=1` 跳过主题恢复。

## 文件及权限

| 检查项 | 限制 |
|---|---|
| ZIP | 最多 72 个条目，含目录，无重名。普通文件压缩后含目录开销 ≤ 1 MiB，解压后 ≤ 3 MiB。音视频额外合计 ≤ 8 MiB，整包 ≤ 9 MiB |
| 文本 | UTF-8，每个文件 ≤ 64 KiB，包括 SVG。JS 不得含 NUL。清单用双引号，无注释或尾逗号 |
| 模板 | 每份 ≤ 200 个元素、嵌套 ≤ 20 层。系统布局另按插槽规则。禁止表单、任意链接、脚本标签、事件属性及嵌入页面 |
| 类名 | 首页和组件共用 ≤ 400 个不同类。每个类匹配 `^[A-Za-z0-9_:/.-]{1,96}$`，至多四个冒号。支持 `md:`、`hover:`，不支持方括号任意值 |
| CSS | 禁止反斜杠（含转义图标）、`@import`、`<style>`、`expression()`、外部资源与手写 data URL。每次 `url()` 引用都按展开后的长度计入 6 MiB 总额，重复大图改用自定义变量 |
| 素材 | `assets/` 下文件名主体只用英文字母、数字、下划线、连字符和一个小写扩展名。支持格式见[原生标签与本地媒体](#原生标签与本地媒体)。启动图与画布另有子集和额度 |
| 数据 | 主题无法联网。站点图标、打开书签和数据修改由宿主执行。预览使用真实数据，取消预览不会撤销书签操作 |

## 打包与验收

在空目录 `my-theme/` 中只写入要交付的文件。下面的 Python 标准库命令从其父目录运行，生成并复查同级 `my-theme.zip`。使用新文件名，避免覆盖已有交付物。

```python
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

root = Path("my-theme")
with ZipFile("my-theme.zip", "x", ZIP_DEFLATED) as z:
    for file in sorted(root.rglob("*")):
        if file.is_file():
            z.write(file, file.relative_to(root).as_posix())
with ZipFile("my-theme.zip") as z:
    paths = set(z.namelist())
    assert z.testzip() is None and len(paths) == len(z.infolist()) <= 72
    assert {"theme.json", "index.html", "style.css"} <= paths
    meta = json.loads(z.read("theme.json").decode("utf-8"))
    assert ("script" in meta) == ("theme.js" in paths)
    if "script" in meta:
        assert meta["apiVersion"] == 3 and meta["script"]["entry"] == "theme.js"
    print(*sorted(paths), sep="\n")
```

**交付前逐项核对**　打包命令只检查归档结构和入口，不能替代下面的检查。

- [ ] 从 ZIP 清单反查文件名、编码、额度和大小写。无外层文件夹、隐藏文件、依赖、类型声明、开发配置或源素材工程。逐个解析 `src poster url() image fontFamily drawImage import` 引用。
- [ ] 搜索、分组、分类、书签各一次。自定义导航保留无条件的 `settings`，组件满足必需槽位，菜单保留兜底循环。没有依赖脚本才能显示的基本操作。
- [ ] 对照 `permissions` 检查每个调用，把按钮名与 `action:` 后缀、文本目标与 `ui`、画布名与 `canvas.get`、设置键与 `settings.get/onChange` 逐个配对。
- [ ] 在有 MarkDock 的环境中，从「外观设置 → 主题库」导入。预览宽屏与窄屏、明暗模式、减少动态效果、长标题、密码书签、无结果和空分类。用键盘搜索、清空、折叠、打开菜单与设置。
- [ ] 脚本主题再试取消预览、应用并刷新、改设置、停用与重启。检查静态回退、首帧、资源用量和日志。无法实测时列出未验证项。

| 现象 | 优先核对 |
|---|---|
| 拒绝导入 | ZIP 根路径、隐藏文件、文本大小、清单字段、必需标签次数、组件专属标签、权限重复 |
| 卡片 CSS 不生效 | 类加在 `.ls-open`，外壳是 `article`。有组件模板时内部内容由组件接管 |
| 文字为空或按钮没反应 | 字段作用域、`data-theme-id` 与普通 `id` 的区别、按钮是否禁用、`events` 权限和事件后缀 |
| 首次绘制后脚本停止 | 在主题开发者工具定位出错事件。核对参数类型、帧内指令数、状态更新数、存储写入频率及跨批次等待 |
| 全屏背景不可见 | `html body .ls-page` 是否透明，首批是否已绘图，自动尺寸变化后是否重绘 |
| 刷新后数据不同 | 预览是否已应用、是否同一浏览器及同一份 ZIP。重新打包可能改变包摘要，设置和存储随之隔离 |

**恢复与迁移**　访问 `/?safe=1` 可跳过恢复并切回 Linear，主题库仍保留。修改主题后重新打包导入。超过 1 MiB 的本机主题需要 IndexedDB。管理员导入到站点私有库，访客导入到本机。跨设备只同步私有库中的原包，设置、脚本开关和存储由每个浏览器独立保存。
