# Watchpost

基于 TypeScript 与 Effect 的轻量级错误与性能监控服务，兼容 Sentry SDK 上报。

## 本地运行

需要 Node.js 22.18+、PostgreSQL 18 与 Docker。Docker 运行在 WSL 时，在 WSL 仓库目录执行 `docker compose`，并确保端口可从 Windows 访问。开发仅使用仓库本地库。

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

`vp run dev` 并行启动控制台、API、relay 与 worker（控制台 `http://localhost:4600`），也可用 `vp run dev:<service>` 单独启动。控制台开发服务器内置 Vite DevTools（`/__devtools/`）与 TanStack Devtools；测试 UI 用 `vp run test:ui`，端到端 UI 用 `vp run test:e2e:ui`，数据库面板用 `vp run db:studio`。`docker compose down -v` 清库；演示数据用 `vp run demo`（仅允许本地库或库名含 `demo`，结束输出演示账号与密码）；迁移用 `vp run db:generate` / `vp run db:migrate`；生产容器参考 `Dockerfile` 与 `compose.prod.yaml`。

升级迁移注意事项与数据库诊断见 [运维文档](docs/operations.md)。

文档索引见 [docs/README.md](docs/README.md)；开发指南见 [AGENTS.md](AGENTS.md)。
