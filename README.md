<p align="center">
  <img src="public/icon.svg" width="64" height="64" alt="">
</p>

<h1 align="center">MarkDock · 签坞</h1>

<p align="center">把 NAS、内网服务和常用网站放在同一个书签首页。</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="docs/DEPLOY.md">群晖、Unraid 与 Compose 部署</a> ·
  <a href="#首页操作">首页操作</a> ·
  <a href="#主题">自定义主题</a> ·
  <a href="#数据与备份">数据与备份</a> ·
  <a href="docs/THEME.md">主题开发规范</a>
</p>

MarkDock 是面向个人和家庭内网的自托管书签管理器。一个管理员维护书签，访客按访问权限浏览。应用和 SQLite 运行在同一个容器里，搜索、编辑、排序和换主题都在首页完成。

- **常用的放前面**。把不同分类的书签置顶到首页，或直接拖动调整组内顺序。星标可以单独筛选。
- **按链接控制访问**。家庭影音入口可以公开，管理面板可以设为私有，临时分享的链接可以单独设密码。
- **同一份书签，不同的首页**。电脑可以用经典侧栏和紧凑列表，手机可以用无侧栏卡片。每个浏览器独立保存外观。
- **支持离线主题**。内置 Linear 和像素背包，支持导入 HTML + CSS 主题包。主题可以使用系统浮动导航，也可以自己安排操作按钮。

## 快速开始

使用发布好的镜像部署到 NAS 或服务器，请直接选择 [群晖 Container Manager](docs/DEPLOY.md#群晖-container-manager)、[Unraid](docs/DEPLOY.md#unraid) 或 [Docker Compose](docs/DEPLOY.md#docker-compose)。Unraid 新安装可全程在 Docker 页面完成，无需打开终端。

以下步骤适用于 Docker Compose v2。在线部署时，将 [compose.yaml](compose.yaml) 和 [.env.example](.env.example) 下载到同一目录。使用源码或离线包时，直接在项目根目录或解压目录中操作。

### 1. 配置首次启动

复制 `.env.example` 为 `.env`。如果已有配置，请保留原文件。打开 `.env`，填写管理员密码，并按需调整其余选项。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `ADMIN_PASSWORD` | 必填 | 设置至少 12 个字符的独立随机密码。登录只需要密码 |
| `BIND_IP` | `127.0.0.1` | 默认仅本机访问。要让局域网设备访问，填写服务器的局域网 IP |
| `PORT` | `3000` | 宿主机对外端口。容器内部固定使用 3000 |
| `DATA_PATH` | 留空 | SQLite 在宿主机上的存储目录，例如 `./markdock-data` 或 `/volume1/docker/markdock/data`。留空时沿用 Docker 命名卷 `navigation-data` |
| `TZ` | `Asia/Shanghai` | 容器时区，使用 IANA 时区名称，如 `Asia/Hong_Kong` 或 `UTC` |
| `SEED_DEMO` | `true` | 首次创建数据库时载入示例书签。想从空库开始，请提前设为 `false` |

**使用宿主机目录**时，请提前创建专用目录，确保容器用户（默认 UID 1000、GID 1000）能读写它。请填写目录路径，勿填写数据库文件名。相对路径以 `./` 或 `../` 开头，相对于 `compose.yaml` 所在目录解析。已有书签时，请先按[迁移说明](#迁移到宿主机目录)复制数据。

### 2. 选择启动方式

**从 GitHub Container Registry 拉取镜像**。默认镜像为 `ghcr.io/sotheboyandthegirlmet/markdock:latest`，支持 Linux AMD64 和 ARM64。

```sh
docker compose up -d --no-build --pull always
```

`latest` 指向最新正式版。升级前先[备份数据](#数据与备份)，再运行上面的命令。单纯重启容器不会下载更新。

**从 GitHub 获取了源码**，在包含 `Dockerfile` 和 `compose.yaml` 的目录运行以下命令。首次构建需要联网下载基础镜像和依赖。

```sh
docker compose up -d --build
```

**已有 Linux x86-64 离线包**，请使用包内配套的 `compose.yaml`，确保镜像标签与归档一致。在只含一份镜像归档的解压目录中准备好 `.env`，再运行以下命令。

```sh
docker load -i ./markdock-*-linux-amd64.tar
docker compose up -d --no-build --pull never
```

### 3. 打开首页

默认访问 [http://127.0.0.1:3000](http://127.0.0.1:3000)。如果设置了 `BIND_IP=192.168.1.20` 和 `PORT=8080`，请访问 `http://192.168.1.20:8080`。只修改部署变量时，可用 `docker compose up -d --no-build --pull never` 应用配置并沿用本地镜像。

点击底栏最右侧的**人像**，输入管理员密码。空库用户可以点击底栏的 **＋ → 新建分类**，然后选择 **＋ → 添加书签**。网址需要包含 `http://` 或 `https://`。

> 建议部署在可信内网，并通过 HTTPS 反向代理访问。请勿将管理员密码、数据库或备份提交到公开仓库。

## 首页操作

以下入口以默认的 Linear 主题为例。

| 想做什么 | 如何操作 |
| --- | --- |
| 搜索书签 | 按 `Ctrl + K` 或 `⌘ + K`，输入名称、描述或网址。按 `Esc` 清空搜索 |
| 快速定位分类 | 点击底栏的文件夹图标。选择分类后会清除搜索并展开目标分组 |
| 编辑书签或分类 | 右键书签或分类标题，触屏设备点击 `···`。按住 `Shift` 右键可打开浏览器菜单 |
| 把常用书签放在最前面 | 右键选择「置顶到首页」。置顶区独立排序，取消置顶后回到原分类 |
| 调整组内顺序 | 在「自定义排序」下拖动书签手柄，松开即保存。也可右键选择「移到本组首位」 |
| 调整分类顺序 | 点击底栏排序按钮，选择「分类排序」。可用空格键选中、方向键移动，再按空格键放下并保存 |
| 切换布局 | 在「外观设置」里选择极简或经典布局，再选择卡片或紧凑列表 |

## 站点设置

管理员登录后，进入 **外观设置 → 站点设置**，也可以右键首页空白处打开。保存后当前页面立即更新，其他设备刷新页面即可看到变化，无需重启容器。

- **站点名称**默认为 MarkDock，最多 32 个字符。Linear 首页、经典侧栏和使用 `{{ site.name }}` 的主题都会同步更新。
- **浏览器标题**留空时使用「站点名称 · 我的书签」，也可独立填写，最多 80 个字符。
- **站点描述**最多 160 个字符，用于网页的 description 元数据，也可在主题中通过 `{{ site.description }}` 显示。
- **站点 Logo** 同步用作浏览器标签页图标。上传不超过 1 MiB 的 PNG、JPEG 或 WebP 图片，服务器会按比例缩放到 128 × 128 的透明画布。点击「恢复默认」并保存即可恢复原图标。

这四项设置保存在 SQLite 中，对所有访客公开。个人主题和布局仍由各自的浏览器保存。

## 访问权限

| 属性 | 访客看到的内容 | 管理员登录后 |
| --- | --- | --- |
| 公开 | 完整书签，可直接打开 | 可直接打开 |
| 私有 | 不显示书签 | 可直接打开 |
| 密码 | 可见名称和分类，输入书签密码后打开 | 打开或编辑时仍需输入书签密码 |

书签密码至少 6 个字符，使用 scrypt 散列保存。未解锁时，服务器不下发该书签的网址、描述和图标。**书签密码只控制导航页对链接的展示，目标服务仍需自行鉴权。** 数据库里的网址以明文保存，请妥善保管数据卷和备份。

管理员会话有效期为 7 天。忘记管理员密码时，更新 `.env` 中的 `ADMIN_PASSWORD`，用原来的 Compose 启动命令重新创建服务。原登录会话随密码变更而失效。

## 主题

打开 **外观设置 → 像素背包**，或选择 **导入主题 ZIP**。预览满意后点击「应用主题」。导入和切换都无需重启容器。

| 主题 | 导航与布局 |
| --- | --- |
| Linear | 系统浮动导航，可切换侧栏、卡片、列表、明暗模式和主题色 |
| 像素背包 | 全屏像素山湖随本地时间切换晨、昼、暮、夜，搭配背包格、底部工具栏和像素风右键菜单 |
| 自定义主题 | 受控 HTML 组件、本地 Tailwind CSS 4 工具类、自定义 CSS、包内图片、音视频、字体和[动态主题 API](docs/THEME.md#动态主题-api) |

使用 `"apiVersion": 2` 可通过[组件样式 API](docs/THEME.md#组件样式-api)设计浮动导航、右键菜单、分类跳转、排序、新建菜单和成功提示。预览条可上下换位。登录、设置和删除确认等弹窗保留在主页面。已有 v1 主题无需修改。

在 `theme.json` 中配置可选的[全局设计变量](docs/THEME.md#全局设计变量)，即可让编辑表单、排序、登录、解锁、删除确认、设置、错误提示和预览条与主题共用配色、圆角、边框和阴影。`tokens.dark` 可单独覆盖深色模式。

使用 [`system` 系统样式](docs/THEME.md#系统样式)可以进一步调整弹窗尺寸、包内背景与字体、按钮渐变、表单控件、交互状态、动效和平板及手机布局。主页面只渲染经过校验的规则，主题 HTML 和 `style.css` 仍在独立页面中运行。完整示例见[像素背包的配置](themes/pixel/theme.json)。

v2 还支持[原生标签与本地媒体](docs/THEME.md#原生标签与本地媒体)，包括图片、静态 SVG、视频壁纸、手动播放的音频、折叠面板和进度条。普通文件的 ZIP 预算为 1 MiB，音视频可额外使用 8 MiB。自动播放的视频必须静音，并跟随系统的减少动态效果偏好。

通过[组件 HTML 模板](docs/THEME.md#组件-html-模板)可以安排搜索框、分类、书签、拖拽手柄、导航、菜单和提示。使用[系统布局插槽](docs/THEME.md#系统布局插槽)调整编辑、设置、登录、确认等弹窗内的字段分组与顺序。实际表单、权限和危险操作确认由 MarkDock 管理。

[像素背包 ZIP](public/themes/pixel.zip) 演示空状态、搜索清空、菜单分组和弹窗布局。[Linear 双布局 ZIP](public/themes/linear.zip) 通过同一套主题 API 实现极简与经典侧栏布局，可切换网格和列表。两个示例都能从「外观设置 → 导入主题 ZIP」预览。

主题可以用 `{{ time.seconds }}` 显示实时时钟，用 `[data-period="night"]` 切换夜间配色，或用 `var(--day-progress)` 计算太阳位置。时间取自访问者的浏览器。指针、视口和滚动进度也可直接用于 CSS。

刷新时，MarkDock 先显示[启动画面](docs/THEME.md#启动画面)，再淡入已就绪的主题。v2 主题可以在 `theme.json` 中设置包内背景图或视频封面、分时段场景、深色与窄屏样式、轮廓配色和过渡时长。[像素背包](themes/pixel/theme.json) 使用同一套配置。恢复失败或超过 10 秒时，本次访问会回退到 Linear，保留已导入的主题包。

浏览器会缓存主题模板、编译好的 CSS 和包内资源。再次打开时，缓存命中即可跳过整包解压和 Tailwind 编译，像素背包也无需重复下载。编译规则变化或编译结果损坏时，系统会从原始 ZIP 重新生成缓存。书签内容、权限和时间等动态数据仍在每次打开时更新。

使用 `"apiVersion": 3` 可选用 [JavaScript 沙盒与 MarkDock API](docs/THEME.md#javascript-沙盒)。`theme.js` 在独立 Worker 的 QuickJS WASM 中运行，可订阅事件、维护状态、更新声明的文本和 CSS 变量，按权限使用主题独立存储和可见书签统计。外观设置中的「启用主题脚本」可单独关闭脚本。停用或脚本异常时保留静态导航。v1、v2 和无脚本主题不加载引擎。

[Canvas 2D 绘图](docs/THEME.md#canvas-2d-绘图) 支持图形、文字、包内图片和动画。可将[全屏背景、前景和局部画布](docs/THEME.md#组合全屏和局部画布)组合使用。全屏图层由 Worker 直接绘制，点击和触摸穿透到导航页面。局部画布保留模板布局、CSS 样式与指针交互。

主题包保存在当前浏览器，最多保留最近应用的一份自定义包。预览使用真实书签，**取消预览不会撤销对书签的修改**。请只导入可信主题。所有版本都禁止内联脚本、事件属性和外部资源。

像素背包的外观设置在底部工具栏的齿轮里。自带导航的第三方主题仍保留右上角的系统设置。若主题显示异常，可以从外观设置切回 Linear，或在站点根地址后加上 `/?safe=1`，例如 `http://127.0.0.1:3000/?safe=1`。

想自己写主题或交给 AI 生成？先阅读 [主题规范与 AI 提示词](docs/THEME.md)，再参考 [像素背包源码](themes/pixel/) 和 [示例 ZIP](public/themes/pixel.zip)。将 `theme.json`、`index.html` 和 `style.css` 直接放在 ZIP 根目录，素材放入 `assets/`。超过 1 MiB 的主题需要浏览器允许使用 IndexedDB 才能保存。

## 数据与备份

| 数据 | 存储位置 |
| --- | --- |
| 书签、分类、排序、站点设置、Logo、缓存图标、登录会话 | `DATA_PATH` 指定的宿主机目录或命名卷 `navigation-data`，统一挂载到容器内 `/data` |
| 管理员密码和部署配置 | 主机上的 `.env` |
| 页面布局、主题选择、启动色和个人外观偏好 | 当前浏览器的 localStorage |
| 原始主题 ZIP、模板、编译后的 CSS 及内嵌图片和字体 | 当前浏览器的 IndexedDB。无法写入时，自定义 ZIP 仍可保存到 localStorage |

两种方式都会在容器重启或重建后保留数据。新安装使用 `markdock.db`，旧版已有的 `navigation.db` 会继续使用。设置 `DATA_PATH=./markdock-data` 后，新数据库位于宿主机的 `./markdock-data/markdock.db`。

**备份**时，先运行 `docker compose stop`，将整个数据目录或命名卷复制到安全位置，另行保管 `.env`，完成后运行 `docker compose start`。如需迁移自定义主题，请保留原始 ZIP。

**升级**时，先备份，再沿用原 Compose 项目名、存储位置和 `.env`。源码部署可更新源码后重新构建，离线部署则导入新镜像并使用配套的 `compose.yaml`。更换部署目录可能改变 Compose 项目名或相对路径，导致挂载空目录。

**从旧版升级**时，请在替换配置前用旧版 `compose.yaml` 执行 `docker compose down`，避免旧服务继续占用端口。将新文件放回原部署目录，保留 `.env`，按上方步骤启动 `markdock` 服务。数据卷名仍为 `navigation-data`。新安装使用 `markdock.db`，已有的 `navigation.db` 会继续使用，无需手动改名。浏览器偏好会在同一访问地址下沿用。

> `docker compose down -v` 会删除项目声明的命名卷。不要在升级或迁移时使用该命令。

### 迁移到宿主机目录

修改 `DATA_PATH` 不会自动复制数据。直接挂载空目录会初始化新库。下面以 Linux 上的 MarkDock 命名卷迁移为例，请在原部署目录执行，确保目标目录尚不存在。

```sh
mkdir ./markdock-data &&
docker compose stop markdock &&
docker cp "$(docker compose ps -aq markdock):/data/." ./markdock-data/ &&
sudo chown -R 1000:1000 ./markdock-data
```

确认目标目录中有原数据库文件，再将 `.env` 中的 `DATA_PATH` 设为 `./markdock-data`。使用上方对应的 `docker compose up` 命令重建容器并核对书签。原命名卷可保留作回退。回退时清空 `DATA_PATH` 并重建容器即可，迁移后写入新目录的数据不会同步到旧卷。

## 常见问题

**手机打不开首页？** 默认只监听本机。将 `BIND_IP` 改为服务器实际的局域网 IP，重新运行对应的启动命令。确认手机能访问该地址和 `PORT` 指定的端口。可用 `docker compose ps` 和 `docker compose logs --tail 50 markdock` 查看服务状态。

**为什么有些网站显示首字母？** 保存书签时，服务器会尝试获取同源的 `/favicon.ico` 或首页声明的图标。请求不跟随重定向，总超时为 3 秒，图标大小上限为 64 KiB。容器无法访问目标站点或图标不符合限制时会显示首字母。请只添加可信地址。

**关闭示例数据后，已有书签会消失吗？** 不会。`SEED_DEMO` 只在初始化数据库时生效。

## 本地开发

项目使用 Next.js、React、TypeScript 和 Node.js 内置 SQLite。建议使用 Node.js 24.15 或更新的 24.x 版本，以兼容主题测试依赖。

首次开发时复制 `.env.example` 为 `.env.local`，填写 `ADMIN_PASSWORD`。在源码根目录运行以下命令。

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

开发服务器使用 `data/markdock.db`。如果已有本地配置，请保留原文件。不要将开发服务器直接用于内网部署。

测试会启动构建后的独立服务器，请按顺序执行以下命令。

```sh
npm run build
npm test
```

集成测试使用临时数据库和本地模拟图标服务。主题测试会核对示例包和源码，并检查模板限制。

构建后运行 `npm run test:sandbox` 可额外验证浏览器中的 Worker、画布绘制、脚本降级与缓存恢复。该测试按 Dockerfile 的目录结构启动临时 standalone 服务，限制页面仅请求本站。默认使用已安装的 Chrome，使用 Edge 时设置环境变量 `MARKDOCK_BROWSER=msedge`。CI 会构建临时 Docker 镜像，在容器中运行同一套浏览器测试。

## 发布镜像

[GitHub Actions 工作流](.github/workflows/docker.yml) 在推送到 `main` 或向其发起 PR 时执行构建和测试。只改动 `.md` 文件时自动跳过，文档和代码一起改动时照常运行。推送格式为 `vX.Y.Z` 的正式版本标签后，测试通过且标签与 `package.json` 版本一致时，工作流会向 GHCR 发布版本号和 `latest` 两个镜像标签。

## 致谢

示例书签的站点图标来自 [SVG Logos](https://github.com/gilbarbara/logos) 和 [Simple Icons](https://simpleicons.org/)。相关商标归各自权利人所有。

## 许可证

MarkDock 采用 [MIT 许可证](LICENSE)。第三方依赖和图标遵循各自的许可条款。
