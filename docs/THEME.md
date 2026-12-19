# MarkDock 主题规范

下文以 v2 静态主题为基础。v3 继承全部 v2 规则，并可选用 [JavaScript 沙盒](#javascript-沙盒)。原有 v1、v2 包无需改动。

主题可以重新组织首页，使用本地 Tailwind CSS 4 工具类和自定义 CSS。请从 [像素背包源码](../themes/pixel/) 或 [示例 ZIP](../public/themes/pixel.zip) 开始。从「外观设置 → 主题库」可选择并预览主题，再决定应用或取消。使用自己的导航时也会保留右上角的系统设置入口。访问 `/?safe=1` 可恢复 Linear，随后回到 `/`。

## 交给 AI 的提示词

> 请根据随附的 MarkDock 主题规范 v2 制作一套原创导航主题。使用 HTML 片段、下文给出的 ls 组件和 Tailwind 4 常规类，补充本地 CSS。使用组件样式 API 统一导航、右键菜单、排序和消息提示的外观。兼顾窄屏、键盘、长标题和密码书签。保留搜索、分类、右键菜单、排序手柄和设置入口。禁止 JavaScript、事件属性、外部请求和 CDN。输出 theme.json、index.html 和 style.css，并将这些文件直接放在 ZIP 根目录。风格要求由我另行提供。

> 按需使用下文的动态主题 API。在文本中放置时间占位符，在 CSS 中读取 .ls-page 的数据属性和变量。为动态装饰保留静态回退，尊重减少动态效果偏好。

> 在 theme.json 的 startup 中指定与首页一致的底色、背景图和面板配色。视频壁纸可将同一张静态封面用于 startup.image 与 video 的 poster。若首页会随时段、深色模式或屏幕比例改变，请让启动画面也使用对应样式。

> 若需要重新排列导航按钮、菜单项内部元素或提示内容，请在 components/ 下只提供需要替换的 HTML 模板。菜单项使用 ls-menu-items 循环，保留系统提供的操作名称和设置入口。使用 ls-command 调用现有菜单操作。弹窗布局只使用 dialogs/ 下的受控插槽，禁止自制密码框。

> 在 theme.json 中用 tokens 设置系统弹窗、表单和主题组件共用的配色、圆角、边框与阴影。用 tokens.dark 补充深色模式差异。颜色写成六位十六进制值，长度使用整数 px。请检查正文、删除提示和焦点在两种模式下都能看清。

> 如需改变系统弹窗、表单与预览条，请用 theme.json 的 system 配置包内字体、背景、尺寸、控件状态与入场动效。按需提供 mobile、tablet 和 dark 覆盖。请勿向 style.css 添加主页面选择器。

> 使用图片、静态 SVG、视频或音频时，把素材一并打包到 assets/，所有路径以 ZIP 根目录为准。视频壁纸请提供封面并静音。不要使用远程地址、手写 data URL 或在循环内重复创建播放器。

## 最小主题

**theme.json** 使用 UTF-8 编码。名称不超过 40 个字符。

```json
{ "apiVersion": 2, "name": "青瓷" }
```

可选的 `startup.background` 用于刷新时的首屏背景。建议与主题的页面底色一致，使用六位十六进制颜色。

```json
{
  "apiVersion": 2,
  "name": "青瓷",
  "startup": { "background": "#eef6f3" }
}
```

点击「应用主题」后，浏览器会单独保存启动色。旧版只配置底色的主题继续可用，省略或填写无效底色时可回退到默认颜色。更多选项见[启动画面](#启动画面)。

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

## 启动画面

v2 的 `startup` 为可选配置。它只影响首页刷新到主题就绪之间的画面。正式页面仍由包内的 HTML 和 CSS 绘制。让两边使用一致的背景图、裁切位置和颜色，可以减少切换时的跳变。

例如，下面的配置使用[像素背包](../themes/pixel/theme.json)现有的两张图片。放在 `theme.json` 中，确保 ZIP 中有对应的 `assets/afternoon.png` 和 `assets/night.png`。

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

**资源和缓存**

- 启动图去重后合计最多 256 KiB，仍计入主题包原有预算。只接受包内图片路径，不支持远程地址、手写 data URL、SVG、视频文件或自定义 CSS。载入视频壁纸时，可将 `<video poster="assets/cover.webp">` 的封面路径同时填入 `startup.image`。
- 应用本机主题后，浏览器会为当前包保存一份启动配置及图片。预览或取消不会替换它。刷新时先绘制启动画面，同时预读 IndexedDB。本机库在 IndexedDB 不可用时也会尝试按包编号保存封面。空间不足时优先保留配色和过渡。切回 Linear 或进入安全模式会清除启动配置。
- 私有主题的启动图和配置仅保存到当前标签页的 `sessionStorage`。刷新时，服务端确认管理员已登录且浏览器中选中的包编号与封面一致，才会显示该封面。新标签页没有封面缓存时会先用该包的启动底色。退出登录后清除当前页的私有封面并恢复本机选择。原始私有 ZIP 仍须每次从站点获取。
- 没有声明启动底色时，宿主会尝试复用上一页可读取的纯色背景。复杂渐变、视频和 Canvas 无法自动还原，建议在 `startup` 中明确提供配色或封面。全屏 Canvas 背景等待第一批脚本结果后再撤下封面，等待最多 750 毫秒。脚本停用或初始化失败时直接显示静态布局。
- 当前标签页最多保存 48 个可见轮廓的位置和尺寸，以及可识别的纯色底色，不保存书签内容或截图。只有主题包、窗口尺寸和深色偏好都匹配才复用轮廓。首次打开时可能只有背景。

## 全局设计变量

v2 主题可以在 `theme.json` 中加入 `tokens`。只想改圆角时写 `"tokens": { "radius": "12px" }` 即可。下例可以直接替换最小主题的 `theme.json`。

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

预览时立即生效。取消预览会恢复先前主题，应用后刷新仍然有效。打开「外观设置 → 深色模式」时，`tokens.dark` 会覆盖同名基础值，其余值继续沿用。可以只配置 `dark`。v1 忽略 `tokens`，v2 未声明变量或当前模式下没有有效字段时保留原有样式。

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

**系统界面。** 变量应用于书签和分类编辑、排序、站点与外观设置、登录退出、密码解锁、复制链接、删除确认、错误提示、预览条及独立设置入口。系统保留结构、表单、文案、操作权限和焦点管理。主页面只通过下方的系统样式接口使用校验过的包内字体和图片。系统按面板底色为原生控件选择明暗模式，检查正文、次要文字、强调文字和危险提示与面板的对比度。低于 4.5∶1 时会换用可读颜色，主按钮自动选择黑色或白色文字。输入底色或边框难以辨认时也会回退。

**主题页面。** 默认导航、菜单和成功提示会读取相同变量。在 `style.css` 中可用 `--ls-background`、`--ls-surface`、`--ls-text`、`--ls-muted`、`--ls-accent`、`--ls-danger`、`--ls-border`、`--ls-border-width`、`--ls-radius`、`--ls-control-radius` 和 `--ls-shadow`。其中 `--ls-accent` 是适合在面板上显示的强调文字色，`--accent` 仍是用户选择的个人主题色。主题自己的 CSS 可以在 iframe 内覆盖这些默认值，不影响系统弹窗。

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

v2 可选用 `theme.json` 的 `system`。下例能直接替换最小主题的配置，无需额外文件。只配置 `system` 时自动补齐默认配色。v1 忽略此字段，已有主题无需迁移。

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

例如将 `"fontFamily": "assets/trail.woff2"` 和 `"image": "assets/evening.png"` 写进 `dialog`，并把对应文件放进 ZIP。完整用法见[像素背包](../themes/pixel/theme.json)。登录、解锁、退出、删除确认、密码、关键操作和报错等文字保留系统字体。系统样式不接受任意 CSS 选择器、脚本、定位或隐藏控件的属性，每次恢复缓存均重新校验。

## 导航选择

保留一个 `<ls-dock></ls-dock>` 即可启用系统导航。它默认固定在底部，包含外观设置。v2 将导航挂在主题根元素 `.ls-page` 下，标签的位置不影响挂载点。写成 `<ls-dock class="tools"></ls-dock>` 可给导航增加 `tools` 类。无需重复创建菜单或编写点击逻辑。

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

上面八个操作在 v1 和 v2 中均可用。v2 还支持 `search` 聚焦搜索框、`toggle-dark` 切换明暗模式、`add` 弹出新建菜单。v2 的首页操作可以包含普通元素、图标和条件内容。全局操作放在分组外。账户按钮根据登录状态打开登录或退出对话框。新增操作始终受系统权限控制。

## 组件 HTML 模板

在 v2 主题的 ZIP 根目录添加 `components/`，只放需要改动的文件。每个文件是一个 HTML 片段。省略文件就沿用该组件的默认结构，已有 CSS 仍然生效。示例见[像素背包的组件模板](../themes/pixel/components/)。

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

- `ls-action` 会生成带有系统事件和可访问名称的按钮。留空时显示对应图标，也可放入普通元素、`{{ action.label }}`、`ls-icon` 和 `ls-if`。按钮不能嵌套。显示较长文字时请给按钮设置合适的宽度。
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

在 v2 的 `style.css` 中使用下表的选择器。默认样式位于 `@layer markdock`，普通 CSS 可以直接覆盖。菜单和提示在没有 `ls-dock` 时依然可用。模板中的 `ls-*` 标签与渲染后的 CSS 类名用途不同，请勿手写菜单节点。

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

**v1 兼容性**　保留 `"apiVersion": 1` 时，系统导航和菜单继续在主页面显示，仍可用 `"chrome": "pixel"`。升级到 v2 后该预设不再生效。请检查原有的全局按钮样式，并参考[像素背包的 CSS](../themes/pixel/style.css)适配组件。

## 数据和布局

| 标签 | 规则 |
| --- | --- |
| `ls-search` | 必须有一个，放在分组外。支持 Ctrl / Cmd + K |
| `ls-groups` | 必须有一个。子内容按可见分组重复，置顶组排第一，实际元素为 section.ls-group |
| `ls-category` | 分组内必须有一个，v2 可包含图标和文字。点击折叠，右键管理。可用 `{{ name }}`、`{{ count }}` |
| `ls-bookmark` | 分组内必须有一个，按书签重复。生成 article 和 .ls-open 按钮，可用 `{{ name }}`、`{{ description }}` |
| `ls-favicon` | 放在书签内，使用系统图标或占位。不会向主题提供书签 URL |
| `ls-if` | name 可取 admin、pinned、starred、locked、private。条件成立时显示内部内容。搜索、分组、分类、书签循环和系统导航不能放在条件里 |

`{{ site.name }}` 和 `{{ site.description }}` 分别读取管理员在「站点设置」中保存的名称和描述。占位符只输出文本，不支持表达式或属性插值。请让 .ls-menu、.ls-group-menu 和 .grip 保持可见可用。不要在主题中放置登录或密码输入框。密码书签解锁前不会提供真实描述或图标。

## 重排首页与状态

[Linear 双布局源码](../themes/linear/)和[可导入 ZIP](../public/themes/linear.zip)展示了用同一套模板切换极简首页、经典侧栏、卡片和列表的做法。[像素背包](../themes/pixel/)演示了不同的结构、弹窗分组和空状态。两套主题都使用 `apiVersion: 2`，无需 JavaScript。

### 首页组件

首页保留原有的搜索、分类、书签循环入口。有对应文件时由组件模板接管内容，入口上的类仍分别应用到输入框、折叠按钮和打开按钮。下面每行列出的必需标签均须恰好出现一次，不能被条件包裹。操作按钮之间不能嵌套。

| 文件 | 必需标签 | 可选内容 |
|---|---|---|
| `components/search.html` | `ls-input` | `ls-clear` 有搜索词时才显示，点击后清空并聚焦 |
| `components/category.html` | `ls-toggle`、`ls-more` | 分类图标 `ls-symbol`、分类操作和统计 |
| `components/bookmark.html` | `ls-open`、`ls-more`、`ls-grip` | 书签图标 `ls-favicon`、状态和书签操作 |

例如在书签卡片中将手柄放到最前面，把编辑放到独立区域。仅在当前用户具有对应权限时出现编辑按钮。系统负责实际拖拽和键盘操作，不能排序时手柄不生成。循环模板不能包含固定 id 或播放器。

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

### 操作、数据和条件

- `ls-action` 新增 `clear`、`sidebar`、`layout`、`site`、`sort-default`、`sort-name`、`sort-latest`、`sort-categories`、`sort-pinned`。侧栏和布局按钮负责切换状态，实际排版由 CSS 决定。站点设置和管理排序仅向管理员显示。
- `ls-command` 必须为空，使用系统图标、操作名称和事件。书签可用 `open copy pin move-first sort-bookmarks star edit delete`。分类可用 `toggle-category add-bookmark sort-bookmarks sort-categories edit delete`。系统只渲染当前右键菜单中存在的操作。删除依然需要系统确认，密码书签仍需解锁。
- 文本可用 `{{ site.title }}`、`{{ page.title }}`、`{{ page.query }}`、`{{ page.sort }}`、`{{ page.count }}`（匹配数），以及 `total.bookmarks total.categories total.starred total.pinned`（当前权限下的总数）。循环内还有 `index`（从 1 起）、`category.name category.symbol bookmark.name bookmark.initial bookmark.access`。菜单项可用 `item.action`，操作按钮内可用 `action.label`。所有值只输出文本。
- `ls-if` 新增 `guest dark light preview pending searching idle descriptions has-description has-pins has-bookmarks has-categories`。筛选、排序和布局条件为 `all filter-starred filter-category sort-default sort-name sort-latest sidebar grid list`。循环内支持 `selected collapsed expanded draggable empty-group first last`。操作按钮内可用 `active`。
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

系统布局只描述控件位置。文件只接受空的 `<ls-slot name="字段名"></ls-slot>`、横向自适应的 `ls-row`、纵向的 `ls-stack`、带边框的 `ls-panel` 和空分隔线 `ls-rule`。每份最多 40 个元素，容器嵌套最多 5 层。禁止加入任意文字、HTML、样式或事件。外观通过 `system` 配置。已有表单控件、焦点、错误信息和事件绑定均由系统提供。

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

每个字段只能出现一次。建议省略公共的 `header` 和 `actions`，系统会在首尾补齐。其余遗漏字段按默认顺序补在自定义内容之后。没有权限或条件不满足的控件保持隐藏。显式排版时，标题必须排第一，操作区必须排最后。设置和复制弹窗没有操作区。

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

v1 和 v2 都可直接在 `index.html` 和 `style.css` 中引用。预览和应用时都会更新。时间来自访问者的本地时钟，时段按固定钟点划分，季节按北半球月份划分，不读取地理位置，也不计算实际日出日落。

### 文本占位符

放在普通元素的文本中，可以和站点名、书签字段混用。不要写到属性、样式或 `ls-action` 的按钮文字中。月、日、时、分、秒都会补足两位。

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

下面的扩展适用于 v2 的首页、组件与主题页状态模板。主页面的弹窗和状态布局仅使用系统插槽。

### 标签与属性

| 类型 | v2 新增标签 | 专用属性 |
| --- | --- | --- |
| 结构 | `article address figure figcaption h4 h5 h6 ol dl dt dd blockquote` | `ol` 支持 `start reversed` |
| 文本 | `pre code kbd samp sub sup mark del ins abbr time q cite u s wbr ruby rt bdi bdo` | `time` 支持 `datetime` |
| 折叠 | `details summary` | `details` 支持 `open`，第一个子元素须为 `summary` |
| 数值 | `progress meter` | `value max`，`meter` 还支持 `min low high optimum` |
| 表格 | `table caption thead tbody tfoot tr th td` | 单元格支持 `colspan rowspan`，表头还支持 `scope` |
| 图片 | `img` | `src alt width height loading decoding` |
| 媒体 | `video audio` | `src controls muted loop preload`，视频还支持 `poster width height autoplay playsinline` |

普通 HTML 元素可写 `class id title lang dir aria-label aria-hidden data-*`，属性值是静态文本。自定义 `id` 必须以英文字母开头，后续仅用英文字母、数字、下划线或短横线，最长 64 个字符。首页和组件之间不可重名，保留 `group-` 和 `ls-` 前缀。循环内请改用类名。宽高属性用正整数，百分比请写到样式里。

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

图片和视频封面支持 PNG、JPG、JPEG、WebP、AVIF、GIF 和 SVG。所有模板统一写 `assets/文件名` 或 `./assets/文件名`。装饰图片请用空的 `alt`。示例中的背包图来自[像素背包](../themes/pixel/assets/pack.png)。

```html
<img src="assets/pack.png" width="48" height="48" alt="背包" decoding="async">
<svg viewBox="0 0 24 24" width="24" height="24" fill="none" aria-hidden="true">
  <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/>
  <path d="M8 12l3 3 5-6" stroke="currentColor" stroke-width="2"/>
</svg>
```

内联 SVG 和包内 `.svg` 文件都允许 `svg g path circle ellipse rect line polyline polygon title desc defs linearGradient radialGradient stop`。可用几何属性、`viewBox`、`transform`、填色、描边、透明度和渐变，`fill`、`stroke` 可用 `url(#渐变ID)`。内联图形用类名配合主题 CSS。请去掉编辑器元数据、内嵌样式、动画、链接、`use`、`foreignObject` 和外部引用。每份 SVG 文件最多 200 个元素、20 层嵌套。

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

内置的[松湖物语](../themes/pine-lake/)是可直接预览的 v3 示例。在「外观设置 → 主题库」选择它，或下载[主题 ZIP](../public/themes/pine-lake.zip)。入口 [theme.js](../themes/pine-lake/theme.js) 负责时间、天气、手记和设置，[scripts](../themes/pine-lake/scripts/) 分别实现人物作息、湖畔和木屋绘制。可对照「主题开发者工具」查看运行状态和资源用量。

在[最小主题](#最小主题)的基础上，将 `theme.json` 改为下面的内容，并在 ZIP 根目录添加 UTF-8 编码的 `theme.js`。脚本声明与文件必须同时提供或同时省略。入口固定为 `theme.js`。`permissions` 可省略，默认空数组。只申请需要的权限，未知或重复权限会导致导入失败。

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

编辑器可使用 [v3 类型声明](markdock.d.ts)。把文件放到开发目录，根据清单另建 `theme-env.d.ts`，例如 `declare const MarkDock: import("./markdock").MarkDockAPI<"ui" | "events" | "storage">`。两个声明文件都不放进 ZIP。

`MarkDock.on(name, fn)` 和 `once(name, fn)` 返回取消订阅函数，也可以用 `off(name, fn)`。这三个函数在 `MarkDock.events` 下同样可用。`await MarkDock.events.emit("refresh", value)` 可在脚本内部派发自定义事件，不能代替系统事件或触发书签操作。

| 权限 | 接口与事件 |
|---|---|
| 无需声明 | `ready` 在入口和微任务执行完后触发。页面隐藏、恢复时触发 `suspend`、`resume`。切换或停用时空闲脚本收到 `dispose`，回调输出会被丢弃。超时或正在执行时可直接终止，不要依赖销毁回调保存数据。 |
| 无需声明 | `state.get(key)`、`state.set(key, value)`、`state.subscribe(key, fn)`。值为字符串、有限数字或布尔值，设为 `null` 删除。改变时同步调用订阅者，并在本批次成功后写到 `.ls-page` 的 `data-theme-键名`。状态只保留到本次会话结束。 |
| `events` | `<ls-button name="add">完成一次</ls-button>` 生成普通按钮，点击或键盘激活时派发 `action:add`。按钮必须提供文字，不得嵌套系统操作。 |
| `events` | `pointermove` 带有主题视口内的归一化坐标 `x y`（0–1）和像素坐标 `clientX clientY`。`MarkDock.viewport` 和 `viewport` 事件提供 `width height scrollY`。指针和视口变化按帧合并。`time` 在订阅后和每秒发送毫秒时间戳，隐藏时暂停。 |
| `ui` | `ui.setText(id, text)` 只输出文本，别名为 `text.set`。`ui.addClass(id, name)`、`removeClass`、`toggle(id, name, enabled)` 更新普通类，保留 `ls-` 和 `md-` 前缀。 |
| `ui` | `style.set("--theme-x", 10)` 设置主题根变量，`ui.setStyle(id, "--theme-x", 10)` 设置元素变量。仅接受 `--theme-` 前缀和简单值，如数字、百分比、十六进制颜色或长度。传入 `null` 移除覆盖。复杂表达式放到样式表中。 |
| `events` | `MarkDock.timer` 和全局 `setTimeout`、`setInterval`、`clearTimeout`、`clearInterval`。 |
| `ui` | `ui.create(parent, id, tag, text)` 与 `ui.remove(id)`。动态按钮还需 `events`。 |
| `ui` 或 `canvas` | `MarkDock.animation`、`requestAnimationFrame` 和 `cancelAnimationFrame`。 |
| `media` | `MarkDock.audio`、`MarkDock.video` 控制包内播放器。播放还需 `events` 和用户操作。 |
| `appearance` | `MarkDock.appearance` 和 `appearance` 事件提供用户偏好 `dark accent layout`。 |
| `canvas` | [Canvas 2D 绘图](#canvas-2d-绘图)、包内图片和动画帧。画布指针事件还需 `events`。 |
| `bookmarks` | `bookmarks.count()` 和 `bookmarks.categories()` 返回当前权限下的数量。`bookmarks.stats()` 和 `bookmarks` 事件提供 `bookmarks categories starred pinned` 四个总数，不受搜索影响。不提供名称、网址、分类明细、搜索词或写操作。 |
| `storage` | `storage.get(key)`、`set(key, value)`、`remove(key)`、`clear()` 同步读写本主题的 JSON 副本，缺失值为 `undefined`。每批成功后由宿主保存。最多 128 个键、256 KiB UTF-8 JSON，每秒最多 10 批写入。 |

状态、存储、按钮、元素、自定义事件及普通类名使用小写字母开头的 1–48 位小写字母、数字和连字符。用唯一的 `data-theme-id` 标记只含文本的普通元素，例如 `span`、`p`、`div`。按钮和目标可放在首页、搜索、导航、空状态、无结果、无星标、加载模板中，不能放在循环、系统操作或菜单中。脚本无法访问 DOM、宿主表单、浏览器存储、网络或后端接口。

### 自定义设置与本地模块

在 v3 清单顶层声明 `settings`，用户可在「外观设置 → 主题库 → 主题自定义设置」中调整、恢复默认。系统负责存储，脚本只读，无需申请 `storage`。预览时可从主题的设置入口打开面板，取消会丢弃改动，应用后按完整 ZIP 的 SHA-256 在本机保存。设置与脚本写入的数据分别保存，`storage.clear()` 不会清空用户偏好。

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

- 最多 24 项。键名唯一，标签最长 40，默认值必须符合类型。开关用布尔值，颜色用六位十六进制。滑块范围在 ±1,000,000 内，`step` 默认 1，最小 0.0001，最多 100,000 步。默认值须落在步长上。
- `settings.get(key)` 读取当前值，未知键返回 `undefined`。`onChange(key, fn)` 返回退订函数。快速调整会合并，回调执行前已更新整份设置。类型声明示例为 `MarkDockAPI<"ui" | "events", { show: boolean; count: number; color: string }>`。
- 入口始终是 `theme.js`。ZIP 含本地模块时入口按 ES 模块执行，否则沿用单文件脚本模式。入口用 `./scripts/stars.js`，模块之间用 `./stars.js`。文件名主体限 1–64 位英文字母、数字、下划线或短横线。最多 16 个模块，单个 64 KiB，模块合计 256 KiB。禁止子目录、上级路径、宿主包和远程地址。

### 动态元素、定时器与音视频

- `ui.create` 在已声明的普通 `data-theme-id` 下追加纯文本子元素，支持 `span`、`small`、`strong` 和 `button`。动态 ID 唯一，不能与静态目标重名。最多同时 64 个，不可嵌套。按钮须有文字，激活后触发 `action:动态ID`。用现有文本、类和变量接口更新，`ui.remove` 仅删除动态元素。停用或异常后恢复静态模板。
- 定时器只接收函数，最多同时 32 个，延迟限制在 16 毫秒至 24 小时。页面隐藏时暂停，恢复后过期的周期任务只执行一次。不要在事件中等待依赖下一次定时器的 Promise。
- `MarkDock.animation.requestFrame(fn)` 与 `cancelFrame(id)` 对应全局动画帧函数。`const cancel = MarkDock.animation.tween(800, p => MarkDock.style.set("--theme-progress", p))` 从首帧开始，在 800 毫秒内把进度从 0 推进到 1，调用 `cancel()` 可提前结束。时长大于 0 且不超过 60 秒。仅有 `ui` 权限时上限为 30 FPS。
- 给主题内的原生播放器声明小写普通 `id`，如 `<audio id="song" src="assets/song.mp3" controls></audio>`。搭配 `<ls-button name="play">播放</ls-button>`，用 `MarkDock.on("action:play", () => MarkDock.audio.play("song"))` 播放。同样支持 `pause(id)`、`seek(id, 秒数)`（0–86400，需已加载时长）、`setVolume(id, 音量)`（0–1）。视频用 `MarkDock.video`，接口相同。脚本不能替换源或取消静音。播放和提高音量仅限真实按钮激活后一秒内的对应回调，每次最多启动一个播放器。浏览器仍可拒绝播放。

### 主题开发者工具

进入「外观设置 → 主题库 → 主题开发者工具」可查看 QuickJS 状态、最近一秒完成的动画帧、JS 内存采样、脚本存储用量、定时器、画布、模块数量和本次日志。异常时显示出错阶段或事件名。「停止脚本」只停止当前会话，「重启脚本」会新建虚拟机，清空运行状态与日志。全局关闭脚本时需先开启才能重启。

### Canvas 2D 绘图

在 v3 清单的 `script.permissions` 中加入 `"canvas"`。需要鼠标、触控笔或触摸时再加入 `"events"`。在 `index.html` 放置空标签，用 `style.css` 控制显示大小，例如 `.sky { display: block; width: 100%; height: auto }`。纯背景层可以加 `pointer-events: none`，避免挡住操作。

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
- 声明 `events` 后，局部画布可用 `canvas.on(type, fn)`，返回退订函数。支持 `pointerdown`、`pointermove`、`pointerup`、`pointercancel`、`pointerleave`。只发送主指针的 `type pointerType buttons x y`，其中 `x y` 使用画布绘图坐标。移动按帧合并。给画布加留白或边框时建议装进外层容器。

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

| 2D 接口 | 支持范围 |
|---|---|
| 形状与路径 | `clearRect fillRect strokeRect beginPath closePath moveTo lineTo rect arc arcTo ellipse quadraticCurveTo bezierCurveTo fill stroke`，角度用弧度 |
| 样式 | `fillStyle strokeStyle globalAlpha lineWidth lineCap lineJoin shadowColor shadowBlur shadowOffsetX shadowOffsetY`。颜色使用十六进制、英文颜色名或常规 RGB、HSL 数字形式。线宽 0.001–256，阴影模糊 0–32，偏移 ±256 |
| 渐变 | `createLinearGradient`、`createRadialGradient`，用 `addColorStop(位置, 颜色)` 添加最多 16 个色标。位置 0–1。先配色再赋给填充或描边样式，修改后重新赋值 |
| 状态与变换 | `save restore translate rotate scale transform setTransform resetTransform`。栈深 16，变换矩阵前四项绝对值不超过 128，平移分量不超过 65536 |
| 文字 | `fillText strokeText font textAlign textBaseline`。每次最多 256 个 UTF-16 码元。使用系统字体，字号 1–256px，例如 `bold 18px sans-serif` |
| 图片 | `drawImage` 的第一个参数是包内 PNG、JPEG 或静态 WebP 路径。支持原尺寸、缩放与裁切三种形式。例如 `ctx.drawImage("assets/bird.png", i * 32, 0, 32, 32, x, y, 64, 64)` 可播放精灵图。像素风可设 `imageSmoothingEnabled = false` |

所有绘制均由独立 Worker 中的 OffscreenCanvas 执行。全屏画布通过 `transferControlToOffscreen()` 直接显示，跳过 PNG 编解码。局部画布在禁脚本 iframe 内用带有 `data-theme-canvas` 的 `img` 显示，仅更新发生绘制的图层。建议缩小频繁重绘的局部画布。脚本只提交白名单指令，不能读取像素、导出画布、获取真实上下文或请求外部图片。浏览器缺少所需的离屏画布或转移能力、脚本关闭或异常时移除画布，请保留静态背景和导航。

- 最多 4 张画布，单边 1–4096，合计最多 4,194,304 像素。图片按首次使用解码，每个会话最多 16 张，单边不超过 4096，另有合计 4,194,304 像素的解码额度。
- 一次初始化或事件的所有画布合计最多 1024 条指令（含属性赋值），其中实际绘制或清除最多 256 次。数值参数范围 ±32768，半径不能为负。单条路径最多 1024 段，重复填充、描边累计最多 4096 段。矩形和图片按缩放面积估算，每批最多 33,554,432 像素。
- 对照 [完整类型声明](markdock.d.ts) 使用支持的接口。它们是 Canvas 2D 的子集，不能把原生 DOM 或图形库直接传给脚本。

### 预览与资源限制

「外观设置 → 主题库 → 启用主题脚本」默认开启，设置保存在当前浏览器，适用于所有主题。关闭后立即撤销脚本对界面的修改。重新打开会重新初始化。无脚本或已停用时不创建 Worker。预览与应用共用一次会话。预览只在内存中写入，取消即丢弃，应用后才持久化。存储按完整 ZIP 的 SHA-256 隔离，同名包和重新打包后字节不同的版本不会共用数据。

- 入口脚本上限 64 KiB，QuickJS 堆上限 16 MiB，栈上限 256 KiB。引擎加载另限 10 秒，初始化执行预算 500 毫秒，单次事件 30 毫秒。宿主额外留出 250 毫秒后强制终止无响应的 Worker。
- 每批最多处理 1024 个微任务、64 次界面或状态变更。入口最后表达式及事件回调返回的 Promise 必须在本批次内成功完成。每个会话最多修改 256 个不同字段。状态字符串最长 256 个 UTF-16 码元，文本 2048 个，变量值 128 个。
- `console.log` 只读取第一个字符串参数，控制台前缀为 `[MarkDock theme.js]`。每次会话最多 16 条，每条最多 256 个 UTF-16 码元，超长或非字符串参数会被忽略。
- 包结构或权限声明无效时拒绝导入。脚本语法错误、运行失败、超时或浏览器不支持 Worker / WASM 时保留静态页面，预览条或外观设置会提示原因。可用 `/?safe=1` 跳过主题恢复。

## 文件及权限

**主题始终禁止发起外部网络请求。** 所有主题素材随 ZIP 提供，不支持 CDN、远程字体、统计服务或第三方接口。QuickJS 随应用构建并由本站提供。用户主动打开书签、MarkDock 自身读取站点图标和保存书签等业务操作由程序负责，不向主题提供通用网络接口。

- v1 和 v2 共用的基础标签有 div、main、header、footer、section、nav、aside、h1 至 h3、p、span、strong、em、small、b、i、ul、li、br、hr。基础属性为 class，ls-action、ls-if 和组件内的 ls-icon 可额外使用 name。v2 的原生标签扩展见上节。
- class 支持英文字母、数字、下划线、冒号、点、斜线和连字符。支持 `sm:`、`md:`、`hover:` 等常规变体。最多 400 个不同类，每个类不超过 96 个字符，不支持方括号任意值。自定义规则请写入 style.css。主题不依赖外部 Tailwind 服务。
- `assets/` 文件名用英文字母、数字、下划线、短横线和小写扩展名。不要嵌套目录。v1 只允许 PNG、JPG、WebP 和 WOFF2，通过 CSS 的 `url(assets/bg.webp)` 引用。样式不支持反斜杠转义、@import 或外部资源。CSS 内展开的资源引用合计最多 6 MiB。
- 普通文件压缩后含 ZIP 目录开销最多 1 MiB，解压后最多 3 MiB。v2 音视频合计另有 8 MiB，整包最多 9 MiB。超过 1 MiB 的本机主题需要 IndexedDB 才能保存。ZIP 最多 72 个条目，每个文本文件（包括 SVG）上限 64 KiB。
- 每份模板最多 200 个元素，嵌套最多 20 层。首页和组件共用 400 个不同类的限额。仅 v3 可包含已声明的 `theme.js` 和配套 `scripts/*.js` 模块。所有模板禁止脚本标签、事件处理器、表单、任意链接和嵌入式页面。只导入可信的主题。
- 导入校验成功后，管理员的 ZIP 加入站点私有库，访客的 ZIP 加入本机主题。可保留多个包，相同 ZIP 按 SHA-256 去重，同名不同包分开显示。取消预览不会移除模板。书签操作会使用真实数据，取消预览不会撤销书签操作。

## 主题库与设备

在「外观设置 → 主题库」中选择任意已导入主题即可预览。旧版保留的单个包会进入本机列表。管理员可点「⋯ → 存入私有库」复制本机主题，原本机副本仍保留。其他设备登录同一站点后，打开或刷新私有库即可取用。移除私有条目对所有设备生效，不会删除另存的本机副本。

私有库只同步原始包及列表信息。每个浏览器独立保存选中主题的编号、设置、脚本开关和存储数据。退出登录后显示本机选择。私有包恢复时由服务端核验管理员身份，浏览器校验包摘要并按导入流程解析，站点不可用或包被删除时回退至 Linear。

## 主题缓存

v3 命中缓存时仍从原始 ZIP 读取 `theme.json`、`theme.js` 及包内模块，重新校验设置、入口与脚本限制。编译结果中不保存可执行脚本。

导入本机主题时，浏览器会将原始 ZIP、模板、编译后的 CSS 和包内资源写入 IndexedDB。音视频按二进制保存，播放器挂载时生成临时地址。再次打开时，系统仍会检查模板标签和属性，并重新绑定当前页面数据。旧版保存在 localStorage 的 ZIP 会在恢复使用时自动迁移，写入成功后才替换旧数据。

修改主题后重新打包导入即可。即使主题名称和版本号相同，系统也会按 ZIP 内容区分。编译规则变化或缓存校验失败时，系统会用原始 ZIP 重建。浏览器不允许写入 IndexedDB 时，系统会尝试使用原有的 localStorage 保存方式，每次打开时重新编译。

切回 Linear 或访问 `/?safe=1` 会保留主题库。清除浏览器站点数据会删除本机包及个人偏好，私有库仍保留在站点数据库中。

## 打包示例

在项目根目录使用 PowerShell 重新打包示例。

```powershell
Compress-Archive -Path themes/pixel/* -DestinationPath public/themes/pixel.zip -Force
```

打包自己的主题时，将路径换成自己的源目录和 ZIP 名称。导入时选择 ZIP 即可，无须重启站点。
