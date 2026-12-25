# Watchpost

基于 TypeScript 与 Effect 的轻量级错误与性能监控服务，兼容 Sentry SDK 上报。

## 本地运行

需要 Node.js 22.18+、PostgreSQL 18 与 Docker。Docker 运行在 WSL 时，在 WSL 仓库目录执行 `docker compose`，并确保端口可从 Windows 访问。开发使用新库，迁移不含旧数据回填。

```bash
vp install
cp .env.example .env
docker compose up -d --wait
vp run db:migrate
vp run ops#provision-identity dev@example.com --organization demo-org --team demo-team
vp run ops#provision-project 1 --organization <organizationId> --slug demo-project --teams <teamId>
```

`provision-identity` 输出密码、`organizationId` 与 `teamId`；`provision-project` 输出 `publicKey`，DSN 为 `http://<publicKey>@localhost:4400/1`。API token 明文只显示一次：

```bash
vp run ops#issue-token ci --email dev@example.com --scopes event:read,event:write --projects 1
```

`vp run dev` 并行启动控制台、API、relay 与 worker；控制台地址 `http://localhost:4600`，可用 `vp run dev:<service>` 单独启动。`docker compose down -v` 清库，演示数据用 `vp run demo`（仅允许本地库或库名含 `demo`，结束输出演示账号与密码），迁移用 `vp run db:generate` / `vp run db:migrate`，生产容器参考 `Dockerfile` 与 `compose.prod.yaml`。

文档：[架构](docs/architecture.md) · [接入协议](docs/protocol.md) · [路线图](docs/roadmap.md) · [测试策略](docs/testing.md) · [查询性能](docs/sql-performance.md) · [开发指南](AGENTS.md)
