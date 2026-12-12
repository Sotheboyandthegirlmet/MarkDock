# MarkDock 部署指南

选择一种方式即可。三种方式都直接拉取 [MarkDock 公开镜像](https://github.com/Sotheboyandthegirlmet/MarkDock/pkgs/container/markdock)，支持 Linux AMD64 和 ARM64，无需安装 Node.js、单独部署数据库或登录 GitHub。

| 你的环境 | 部署入口 | 示例数据目录 |
| --- | --- | --- |
| 群晖 DSM，已安装 Container Manager | [项目向导](#群晖-container-manager) | `/volume1/docker/markdock/data` |
| Unraid，已启用 Docker | [Docker 页面手动添加容器](#unraid) | `/mnt/user/appdata/markdock` |
| Linux 服务器，已安装 Docker Compose v2 | [命令行部署](#docker-compose) | 项目目录下的 `./markdock-data` |

示例使用固定版本 `ghcr.io/sotheboyandthegirlmet/markdock:0.5.0`。将 `192.168.1.20` 替换为设备实际的局域网 IP。示例将宿主机 **3080** 端口映射到容器 **3000/TCP**，因此访问地址为 `http://192.168.1.20:3080`。如果 3080 已被占用，只修改宿主机端口。

## 开始前

- **准备密码**。使用密码管理器生成至少 12 个字符的独立随机密码。不要分享含密码的配置文件或截图。建议仅在可信内网访问，跨网络使用时请配置 HTTPS 和访问控制。
- **准备目录**。将宿主机的专用数据目录以读写方式挂载到容器的 `/data`。容器进程使用 UID 1000、GID 1000，需要在目录内创建和修改文件。请挂载整个目录，保留 SQLite 可能生成的辅助文件。
- **保留已有数据**。以下示例按新安装编写。如果之前使用了命名卷，直接换成空目录会创建新库。请先按[迁移步骤](../README.md#迁移到宿主机目录)复制旧数据。
- **选择初始内容**。本文将 `SEED_DEMO` 设为 `false`，首次启动只有空白首页。想体验示例书签，请在首次启动前设为 `true`。已有数据库不受该选项影响。

## 群晖 Container Manager

适用于提供「项目」功能的群晖 Container Manager。可对照[群晖项目向导](https://kb.synology.com/en-global/DSM/help/ContainerManager/docker_project)操作。

1. 在 File Station 中打开 `docker` 共享文件夹，创建 `markdock` 文件夹，再在里面创建 `data` 子目录。确认容器用户能读写 `data`。存储空间编号可能不是 `volume1`，以实际路径为准。
2. 在电脑上创建纯文本文件 `markdock.env`，复制下面的内容并填入密码。将文件上传到 `docker/markdock/`，与 `data` 文件夹同级。请确认文件名没有多余的 `.txt` 后缀。

```dotenv
ADMIN_PASSWORD=
TZ=Asia/Shanghai
SEED_DEMO=false
```

3. 打开 **Container Manager → 项目 → 新增**。项目名称填 `markdock`，路径选择刚才的 `docker/markdock`，来源选择在编辑器中创建 `docker-compose.yml`。
4. 粘贴下面的配置，修改 IP 后继续。两个以 `./` 开头的路径都相对于上一步选定的项目目录。

```yaml
services:
  markdock:
    image: ghcr.io/sotheboyandthegirlmet/markdock:0.5.0
    restart: unless-stopped
    ports:
      - "192.168.1.20:3080:3000"
    env_file:
      - ./markdock.env
    volumes:
      - ./data:/data
```

5. 使用端口直连时无需启用 Web Station 门户。完成向导并启动项目，等待镜像拉取完成。在「容器」中确认 MarkDock 正在运行，然后[验证部署](#验证部署)。

如果日志提示数据库无法写入，可在 DSM 中为容器用户授予数据目录的读写权限。也可以在已启用 SSH 的群晖上，确认路径和目录归属后，仅对新建的专用空目录执行以下命令。

```sh
sudo chown 1000:1000 /volume1/docker/markdock/data
```

## Unraid

使用 Unraid 自带的 Docker 管理页面即可。路径和端口填写方式可参考 [Unraid 容器管理文档](https://docs.unraid.net/unraid-os/using-unraid-to/run-docker-containers/managing-and-customizing-containers/)。

1. 在 Unraid 的 `appdata` 共享中为 MarkDock 准备专用目录。如果准备从空目录开始，可以在 Unraid 终端执行以下命令。若目录已存在，请先检查原有数据和权限。

```sh
mkdir /mnt/user/appdata/markdock && chown 1000:1000 /mnt/user/appdata/markdock
```

2. 打开 **Docker → Add Container**，无需选择社区模板。按下表填写基本信息。

| 字段 | 填写内容 |
| --- | --- |
| Name | `markdock` |
| Repository | `ghcr.io/sotheboyandthegirlmet/markdock:0.5.0` |
| Network Type | `Bridge` |
| Privileged | 关闭 |
| WebUI（可选，在 Advanced View 中） | `http://[IP]:[PORT:3000]` |

3. 点击 **Add another Path, Port, Variable, Label or Device**，逐项添加下面的映射和变量。若已有同名条目，编辑原条目即可。

| 类型 | 容器端字段 | 宿主机端或变量值 |
| --- | --- | --- |
| Port | Container Port 填 `3000`，协议选 TCP | Host Port 填 `3080` |
| Path | Container Path 填 `/data` | Host Path 填 `/mnt/user/appdata/markdock`，模式选 Read/Write |
| Variable | Key 填 `ADMIN_PASSWORD` | 自己生成的管理员密码 |
| Variable | Key 填 `TZ` | `Asia/Shanghai` |
| Variable | Key 填 `SEED_DEMO` | `false` |

4. 点击 **Apply** 或 **Create**，等待安装完成并点击 **Done**。回到 Docker 页面，按需打开 **Auto-Start**。从容器菜单打开 WebUI，或直接访问 Unraid 的局域网地址和宿主机端口。

> Unraid 的端口和路径由界面映射完成。无需额外添加 `PORT`、`BIND_IP` 或 `DATA_PATH` 环境变量。请勿将管理端口转发到公网。

## Docker Compose

以下命令在 Linux 上执行。首次部署时创建一个独立目录并进入，之后的命令都在该目录中运行。

```sh
mkdir markdock && cd markdock
mkdir markdock-data && sudo chown 1000:1000 markdock-data
```

### 1. 创建配置文件

创建 `.env`，填写管理员密码并修改 IP。这里的 `BIND_IP`、`PORT` 和 `DATA_PATH` 由 Compose 用来生成端口和目录映射。其余三项传给容器。变量写法可参考 [Docker Compose 变量替换文档](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)。

```dotenv
ADMIN_PASSWORD=
BIND_IP=192.168.1.20
PORT=3080
DATA_PATH=./markdock-data
TZ=Asia/Shanghai
SEED_DEMO=false
```

在同一目录创建 `compose.yaml`。这份配置可以独立使用，无需下载源码或 Dockerfile。

```yaml
services:
  markdock:
    image: ghcr.io/sotheboyandthegirlmet/markdock:0.5.0
    restart: unless-stopped
    ports:
      - "${BIND_IP:-127.0.0.1}:${PORT:-3000}:3000"
    environment:
      ADMIN_PASSWORD: ${ADMIN_PASSWORD:?Set ADMIN_PASSWORD in .env first}
      TZ: ${TZ:-Asia/Shanghai}
      SEED_DEMO: ${SEED_DEMO:-true}
    volumes:
      - "${DATA_PATH:-navigation-data}:/data"
volumes:
  navigation-data:
```

若只允许服务器本机访问，把 `BIND_IP` 设为 `127.0.0.1`。若希望 Docker 管理存储，将 `DATA_PATH` 留空，Compose 会使用命名卷 `navigation-data`。

### 2. 启动服务

```sh
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
```

如果配置检查报错，请先修正 `.env` 和 `compose.yaml`。修改部署变量后，重新运行 `docker compose up -d` 以应用新配置。

## 验证部署

1. 在同一局域网的设备上打开 `http://192.168.1.20:3080`，请使用你的实际地址。默认主题下点击底栏最右侧的人像，用 `ADMIN_PASSWORD` 登录。
2. 点击底栏 **＋ → 新建分类**，再添加一条测试书签。使用上面的宿主机目录映射时，检查数据目录内是否生成了 `markdock.db`。旧安装可能沿用 `navigation.db`。
3. 重新启动容器，刷新页面，确认书签仍在。若要更换站点名称或 Logo，登录后进入 **外观设置 → 站点设置**。

## 更新与备份

更新前先停止容器，备份完整的数据目录和配置文件。若使用命名卷，请按 [README 的数据与备份说明](../README.md#数据与备份)处理。不要使用 `docker compose down -v` 清理仍在使用的命名卷。

| 平台 | 升级固定版本的方法 |
| --- | --- |
| 群晖 | 编辑项目的 YAML 配置，更新 `image` 末尾的版本号并重新部署，保留原项目路径和数据目录 |
| Unraid | 编辑容器，修改 Repository 末尾的版本号并应用，保留原 Path 映射 |
| Docker Compose | 修改 `compose.yaml` 的镜像版本号，再运行 `docker compose pull` 和 `docker compose up -d` |

也可以将 `:0.5.0` 换成 `:latest` 跟随最新发布版。更新时仍需拉取新镜像并用它重建容器，单纯重启不会下载更新。

## 常见问题

| 现象 | 优先检查 |
| --- | --- |
| 手机无法访问 | 检查访问的是 NAS 的局域网 IP 和宿主机端口。确认端口未被占用，防火墙允许可信局域网访问 |
| 无法登录 | 确认管理员密码已填写且至少 12 个字符。群晖检查 `markdock.env`，Unraid 检查 Variable，Compose 检查 `.env` |
| 提示 SQLite 无法打开或只读 | 核对 `/data` 是否映射到可写目录，检查 UID 1000 的目录权限和剩余空间 |
| 更新后书签消失 | 先停止新容器，核对原数据路径或 Compose 项目名。挂载空目录会初始化新数据库，请勿覆盖原库 |
| 镜像拉取失败 | 检查 NAS 能否访问 `ghcr.io`、镜像名和标签是否正确，以及 CPU 架构是否受支持 |

群晖和 Unraid 可在容器菜单中查看日志。Compose 用户可运行 `docker compose logs --tail 50 markdock`。
