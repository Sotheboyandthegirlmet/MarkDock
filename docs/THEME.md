# MarkDock 主题规范 v1

主题可以重新组织首页，使用本地 Tailwind CSS 4 工具类和自定义 CSS。请从 [像素背包源码](../themes/pixel/) 或 [示例 ZIP](../public/themes/pixel.zip) 开始。外观设置支持预览、取消和应用。使用自己的导航时也会保留右上角的系统设置入口。访问 `/?safe=1` 可恢复 Linear，随后回到 `/`。

## 交给 AI 的提示词

> 请根据随附的 MarkDock 主题规范 v1 制作一套原创导航主题。使用 HTML 片段、下文给出的 ls 组件和 Tailwind 4 常规类，补充本地 CSS。兼顾窄屏、键盘、长标题和密码书签。保留搜索、分类、右键菜单、排序手柄和设置入口。禁止 JavaScript、事件属性、外部请求和 CDN。输出 theme.json、index.html 和 style.css，并将这些文件直接放在 ZIP 根目录。风格要求由我另行提供。

## 最小主题

**theme.json** 使用 UTF-8 编码。名称不超过 40 个字符。

```json
{ "apiVersion": 1, "name": "青瓷" }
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

## 导航选择

包含 `<ls-dock></ls-dock>` 会启用固定在主页面底部的系统导航栏，主题 CSS 无法修改它。完全自定义导航时，去掉该标签，并在循环及条件外放置 `settings` 操作。示例导航如下。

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

以上八个操作是完整的白名单。操作标签只接受纯文本，不能放在分组内。账户按钮根据登录状态打开登录或退出对话框。新增操作始终受系统权限控制。

## 数据和布局

| 标签 | 规则 |
| --- | --- |
| `ls-search` | 必须有一个，放在分组外。支持 Ctrl / Cmd + K |
| `ls-groups` | 必须有一个。子内容按可见分组重复，置顶组排第一，实际元素为 section.ls-group |
| `ls-category` | 分组内必须有一个，纯文本。点击折叠，右键管理。可用 `{{ name }}`、`{{ count }}` |
| `ls-bookmark` | 分组内必须有一个，按书签重复。生成 article 和 .ls-open 按钮，可用 `{{ name }}`、`{{ description }}` |
| `ls-favicon` | 放在书签内，使用系统图标或占位。不会向主题提供书签 URL |
| `ls-if` | name 可取 admin、pinned、starred、locked、private。条件成立时显示内部内容。搜索、分组、分类、书签循环和系统导航不能放在条件里 |

`{{ site.name }}` 和 `{{ site.description }}` 分别读取管理员在「站点设置」中保存的名称和描述。占位符只输出文本，不支持表达式或属性插值。请让 .ls-menu、.ls-group-menu 和 .grip 保持可见可用。不要在主题中放置登录或密码输入框。密码书签解锁前不会提供真实描述或图标。

## 文件及权限

- 普通 HTML 标签支持 div、main、header、footer、section、nav、aside、h1 至 h3、p、span、strong、em、small、b、i、ul、li、br、hr。仅允许 class 属性，ls-action 和 ls-if 可额外使用 name。
- class 支持英文字母、数字、下划线、冒号、点、斜线和连字符。支持 `sm:`、`md:`、`hover:` 等常规变体。最多 400 个不同类，每个类不超过 96 个字符，不支持方括号任意值。自定义规则请写入 style.css。主题不依赖外部 Tailwind 服务。
- 可选 `assets/` 下的 PNG、JPG、WebP 和 WOFF2，通过 CSS 的 `url(assets/bg.webp)` 引用。文件名用英文字母、数字、下划线、短横线和小写扩展名。不要嵌套目录。样式不支持反斜杠转义、@import、image-set 或外部资源。
- ZIP 上限 1 MiB，总解压大小上限 3 MiB，最多 40 个条目，每个文本文件上限 64 KiB。模板最多 200 个元素，嵌套最多 20 层。禁止脚本文件、事件处理器、表单、任意链接和嵌入式页面。只导入可信的主题。
- 当前浏览器保留最近应用的一份自定义包，应用新的自定义包会替换旧包。预览不替换旧包。书签操作会使用真实数据，取消预览不会撤销书签操作。

## 打包示例

在项目根目录使用 PowerShell 重新打包示例。

```powershell
Compress-Archive -Path themes/pixel/* -DestinationPath public/themes/pixel.zip -Force
```

打包自己的主题时，将路径换成自己的源目录和 ZIP 名称。导入时选择 ZIP 即可，无须重启站点。
