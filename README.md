# Watchpost

基于 TypeScript 和 Effect 的轻量级错误监控服务，支持 Sentry SDK 错误事件接入、归组与 Issue 管理。监控控制台（`apps/console`）目前只有布局与占位页。

## 本地运行

需要 Node.js 22.18+ 和 PostgreSQL。开发使用新建数据库，当前迁移不包含旧数据回填。

```bash
vp install
docker run -d --name watchpost-db -p 5432:5432 \
  -e POSTGRES_USER=watchpost -e POSTGRES_PASSWORD=watchpost -e POSTGRES_DB=watchpost \
  postgres:17
export DATABASE_URL=postgres://watchpost:watchpost@localhost:5432/watchpost
vp run db:migrate
vp run projects#provision 1
```

创建命令输出 `publicKey` 和管理 `token`。SDK DSN 为 `http://<publicKey>@localhost:4400/1`，API 使用 `Authorization: Bearer <token>`。

在三个终端分别设置 `DATABASE_URL` 并启动：

```bash
vp run dev:relay
vp run dev:worker
vp run dev:api
```

以上环境变量写法适用于 Bash；PowerShell 使用 `$env:DATABASE_URL = "连接串"`。relay 只接收任务，事件处理需要 worker。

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
