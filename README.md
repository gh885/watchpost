# Watchpost

基于 TypeScript 和 Effect 的轻量级错误监控服务，支持 Sentry SDK 错误事件接入、归组与 Issue 管理。

## 本地运行

需要 Node.js 22.18+、PostgreSQL 18 和 Docker。若 Windows 侧没有 Docker CLI、Docker Engine 运行在 WSL Ubuntu 中，请在 WSL 终端进入仓库目录后运行下面的 `docker compose` 命令；在 Windows 终端启动应用时，确保 WSL 中的数据库端口可从 Windows 访问。开发使用新建数据库，当前迁移不包含旧数据回填。

```bash
vp install
cp .env.example .env
docker compose up -d --wait
vp run db:migrate
vp run ops#provision-identity dev@example.com --organization demo-org --team demo-team
vp run ops#provision-project 1 --organization <organizationId> --slug demo-project --teams <teamId>
```

provision-identity 输出登录密码、`organizationId` 与 `teamId`，将后两项填入 provision-project；provision-project 输出 `publicKey`。SDK DSN 为 `http://<publicKey>@localhost:4400/1`，项目 ID 使用数字以兼容 Sentry SDK。

API token 单独签发（明文只显示一次）：

```bash
vp run ops#token ci --email dev@example.com --scopes event:read,event:write --projects 1
```

启动全部应用服务：

```bash
vp run dev
```

该命令会并行启动控制台、API、relay 和 worker，并在终端按服务标记日志。控制台地址为 `http://localhost:4600`，使用上述邮箱密码登录。也可以用 `vp run dev:api`、`vp run dev:relay`、`vp run dev:worker` 或 `vp run dev:console` 单独启动服务。`docker compose down` 停库，`docker compose down -v` 同时删除数据。

写演示数据用 `vp run demo#demo`（只允许本地库或库名含 demo 的库）。

迁移在根目录统一生成与应用：`vp run db:generate`、`vp run db:migrate`。运行测试用 `vp run test`，分层与依赖见 [测试策略](docs/testing.md)。协议范围见 [接入协议](docs/protocol.md)，包边界见 [架构](docs/architecture.md)，查询计划见 [查询性能](docs/sql-performance.md)，分期目标与已知缺口见 [路线图](docs/roadmap.md)。接口与配置见各应用 README。开发约定见 [AGENTS.md](AGENTS.md)。
