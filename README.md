# Watchpost

基于 TypeScript 和 Effect 的轻量级错误监控服务，支持 Sentry SDK 错误事件接入、归组与 Issue 管理。控制台通过 TanStack Query 接入项目选择、Issue 查询与状态管理、事件列表及详情。

## 本地运行

需要 Node.js 22.18+、PostgreSQL 18 和 Docker。若 Windows 侧没有 Docker CLI、Docker Engine 运行在 WSL Ubuntu 中，请在 WSL 终端进入仓库目录后运行下面的 `docker compose` 命令；在 Windows 终端启动应用时，确保 WSL 中的数据库端口可从 Windows 访问。开发使用新建数据库，当前迁移不包含旧数据回填。

```bash
vp install
cp .env.example .env
docker compose up -d --wait
vp run db:migrate
vp run identity#provision dev@example.com --organization demo-org --team demo-team
vp run projects#provision 1 --organization <organizationId> --slug demo-project --teams <teamId>
```

identity 输出登录密码、`organizationId` 与 `teamId`，将后两项填入 projects 命令；projects 输出 `publicKey`。SDK DSN 为 `http://<publicKey>@localhost:4400/1`，项目 ID 使用数字以兼容 Sentry SDK。

应用入口与迁移配置读取根目录 `.env`；`vp run` 不透传 shell 环境变量。

API token 单独签发（明文只显示一次）：

```bash
vp run identity#token ci --email dev@example.com --scopes event:read,event:write --projects 1
```

分别在四个终端启动：

```bash
vp run dev:relay
vp run dev:worker
vp run dev:api
vp run dev:console
```

控制台地址为 `http://localhost:4600`，使用上述邮箱密码登录。relay 只负责接收，处理事件需启动 worker。`docker compose down` 停库，`docker compose down -v` 同时删除数据。

## 开发命令

| 命令                                       | 用途                                     |
| ------------------------------------------ | ---------------------------------------- |
| `vp run dev`                               | 官网占位页                               |
| `vp run dev:console`                       | 控制台（`http://localhost:4600`）        |
| `vp run dev:ui` / `vp run dev:stories`     | 组件预览 / Storybook                     |
| `vp run db:generate` / `vp run db:migrate` | 生成 / 执行迁移                          |
| `vp run capture-envelope`                  | 采集真实 SDK 请求样本                    |
| `vp run i18n:check` / `vp run i18n:ui`     | 校验词条 / 浏览器里浏览编辑词条          |
| `vp run ready`                             | 格式、类型、lint、死代码、测试与构建检查 |

协议范围见 [接入协议](docs/protocol.md)，包边界见 [架构](docs/architecture.md)，接口与配置见各应用 README。开发约定见 [AGENTS.md](AGENTS.md)。
