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

存量内部 ID 重写迁移会短暂锁定事件与入站队列表；执行前暂停 Worker 并等待有效租约结束，迁移不清库。旧的事件分页游标与任务 ID 需重新获取，客户端 `event_id` 与业务关联不变。

升级 Uptime 租约与项目停用策略前，停止旧 API 和 Worker，等在途请求结束再迁移。租约令牌迁移清空旧租约；项目停用迁移关闭已停用项目的规则和监控，取消项目、规则或监控已失效的未投递通知（含失败重试），保留拨测历史和已投递记录。

入站去重外键迁移会从现存错误和事务队列补齐缺失的去重记录，期间暂停三张表的写入；事务正文反查索引构建期间会阻塞 `spans` 写入。积压较多时先排空队列并安排迁移窗口。

升级事件与指纹归属前停旧 API 和 Worker，备份后迁移，再一起启动新版。附件、反馈保留，事件过期或删除后不再提供 Issue 关联。单指纹 Issue 不要求保留事件；已有合并需要完整的事件索引来拆分生命周期与发布区间。历史指纹、重定向或区间无法核对时迁移会回滚，需从备份恢复缺失数据再试。旧版合并时已删除的子 Issue 解决时间和发布锚点无法从旧快照恢复。

## 数据库诊断

仓库 Compose 已预加载 `pg_stat_statements`，迁移在当前库安装扩展。已有容器执行 `docker compose up -d --wait postgres` 与 `vp run db:migrate`（会短暂断开连接但保留数据卷）；外部 PostgreSQL 需管理员预加载该模块并启用 `compute_query_id` 后迁移。

```bash
vp run ops#database diagnostics --limit 20 --sort time
```

`--sort` 支持 `time`、`calls`、`reads`、`temp`、`wal`。默认不读取 SQL 文本；确需定位时显式加 `--include-query-text`，输出可能含敏感字面量与标识符，不应上传或公开。命令不重置统计、不授予权限；查看其他角色的完整查询信息需管理员授予 `pg_read_all_stats`。

文档：[架构](docs/architecture.md) · [接入协议](docs/protocol.md) · [路线图](docs/roadmap.md) · [测试策略](docs/testing.md) · [查询性能](docs/sql-performance.md) · [开发指南](AGENTS.md)
