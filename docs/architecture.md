# 架构

## 包边界

- `apps/worker` 持有事件处理编排：领取、并发、超时与重试策略；`event_manager.ts` 负责单次 delivery 的跨领域事务。
- `packages/events` 只放事件词汇与纯逻辑（归一化、描述、归组），不依赖存储包。
- `packages/eventstore`、`issues`、`identity`、`projects`、`inbox` 各自持有领域与存储；PostgreSQL 实现留在包内，连接与迁移由应用装配。
- `packages/model` 是跨领域冻结词汇（ID、游标、搜索词法、失败码）；`packages/contract` 只描述对外形状与错误，可在浏览器执行。
- `apps/ops` 只做运维命令入口，领域操作留在包内。

## 事件处理

未完成任务在租约到期后可重新领取。重复事件在业务事务回滚后确认，不重复计数。接收时间与项目配置在入口固化，重试不替换。

`IngestQueue.complete` 与 `fail` 取调用方事务的 `Db`；worker 在 `Database.transaction` 内完成业务写入与任务确认，两者原子提交。

失败码是持久化的外部分类；是否重试由 worker 的 `RETRYABLE` 决定，未知错误与次数耗尽记为 `Defect`，不重试。

归一化、归组和描述是纯函数。

## 事件存储

事件正文与索引分离：原文压缩后存 `event_node`，语义等同 Sentry 的 nodestore；`events` 只有可查询列与归组结果。读单个事件合并两处，列表不读正文。原文保留 SDK 未声明的字段，视图层直接消费 `raw`，不必每加一个字段就改契约。

`event_node` 按 TTL 清理，保留期是 worker 配置；`ingest_inbox` 的 `completed` 与 `failed` 记录按去重窗口清理；`events.user_key` 是用户身份的写入投影，统计只查这一列。

## 查询与时间边界

查询的时间过滤统一为半开区间 `[start, end)`；事件列表、Issue 统计与趋势分桶使用同一约定。改动任一处都要同步游标与次级排序，避免重复或漏数。

Issue 的 last_seen 会变化，跨页查询不提供快照保证。

列表查询按职责拆分在 `issues/src/postgres/`：`list-metrics.ts`（事件计数、用户数与趋势）、`list-conditions.ts`（筛选与游标）、`list-query.ts`（排序、投影与解码）、`queries.ts`（写入与其他用例）。改动游标时必须同时核对排序与次级排序。

迁移统一在根目录 `drizzle/`：`vp run db:generate` 生成、`vp run db:migrate` 应用，单一日志、单一 `__drizzle_migrations` 账本。不保留旧 journal 兼容路径；没有迁移历史的库按空库重建。

数据库约束承载并发下的不变量：`ingest_inbox` 的状态与次数、`issues` 的计数与首末时间顺序、`events`/`projects` 的配置修订号。领域 Schema 只做边界解码，不替代这些约束。

通知与外部集成须通过事务 Outbox 可靠发布，不在事件事务内发起外部请求。
