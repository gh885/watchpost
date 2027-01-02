# 文档索引

Watchpost 是基于 TypeScript 与 Effect 的轻量级错误与性能监控服务，兼容 Sentry SDK 上报。仓库由五个应用（`relay` 接收入站、`api` 内部接口、`console` 控制台、`worker` 后台处理、`ops` 运维命令）与按领域拆分的 `packages/*` 组成。运行方式见根 [README](../README.md)，开发流程见 [AGENTS.md](../AGENTS.md)。

## 阅读路径

- 第一次接触：根 [README](../README.md) → 本文 → [架构](architecture.md) → 按需读领域文档。
- 改某个领域：先读 `docs/domains/` 对应文档，再看该包 `AGENTS.md` 的局部约束；协议相关再看 [protocol.md](protocol.md)。
- 运维与升级：根 [README](../README.md) 的本地运行 → [运维](operations.md)。
- 测试与性能：[测试策略](testing.md)、[查询性能](sql-performance.md)。

## 文档分工

- 根 `README.md`：本地运行与使用事实。
- 根 `AGENTS.md`：协作流程与跨包代码规范。
- 包内 `AGENTS.md`：该包代码表达不了的局部约束。
- `docs/architecture.md`：跨包结构不变量与依赖方向。
- `docs/domains/`：各领域的模型、不变量、并发、清理与 Sentry 参照取舍。
- `docs/protocol.md` 及同层协议文档：入站协议与对外兼容偏差。
- `docs/operations.md`：升级迁移与数据库诊断。

## 索引

| 文档                                       | 内容                                               |
| ------------------------------------------ | -------------------------------------------------- |
| [architecture.md](architecture.md)         | 包形态、依赖方向与跨包结构不变量                   |
| [domains/ingest.md](domains/ingest.md)     | 入站队列、去重、重放、租约、符号化与清理           |
| [domains/issues.md](domains/issues.md)     | 归组、合并拆分、事件归属、搜索翻页与活动流消费     |
| [domains/events.md](domains/events.md)     | 事件模型与归一化、事件存储、Trace 与时间序列统计   |
| [domains/alerts.md](domains/alerts.md)     | 告警规则求值、Outbox 与通知投递保留                |
| [domains/monitors.md](domains/monitors.md) | Cron 签到与 Uptime 拨测                            |
| [domains/releases.md](domains/releases.md) | Release 删除保留、产物上传与提交                   |
| [domains/accounts.md](domains/accounts.md) | 项目生命周期与停用、认证授权、删除审计与控制台取舍 |
| [protocol.md](protocol.md)                 | Envelope 鉴权、解帧、提交与归一化                  |
| [filtering.md](filtering.md)               | 来源白名单与入站过滤规则                           |
| [quota.md](quota.md)                       | 用量记账与项目配额                                 |
| [sentry-cli.md](sentry-cli.md)             | `sentry-cli` `/api/0/` 端点偏差                    |
| [operations.md](operations.md)             | 升级迁移注意事项与数据库诊断                       |
| [testing.md](testing.md)                   | 测试策略与门禁                                     |
| [sql-performance.md](sql-performance.md)   | 查询诊断口径、索引取舍与基准                       |
| [roadmap.md](roadmap.md)                   | 阶段目标、范围边界与已知缺口                       |
