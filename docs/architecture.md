# 架构

## 包边界

- `apps/worker` 持有事件编排（领取、退避、并发与跨领域事务 `event_manager.ts`）；`apps/ops` 只做 CLI 装配；`packages/testing` 仅限 `devDependencies`。
- `packages/events` 与 `packages/symbolication` 只放纯逻辑，不依赖存储包；`packages/failure` 持有 9 个客户端可见失败类；`packages/wire` 只共享双端线格式；`packages/contract` 只描述 HTTP 契约，不依赖存储。
- 领域包（`eventstore`、`issues`、`identity`、`projects`、`inbox`、`alerts`、`artifacts`、`releases`、`traces`）各自持有模型与存储，统一四个出口：根入口（Schema/Brand ID/纯函数）、`./service`（`Context.Service`）、`./db`（Layer 与运维操作）、`./db/schema`（Drizzle 表）。依赖单向：模型 ← 服务 ← 表 ← 存储实现；浏览器与契约只引根入口。

## 错误与可观测性

客户端可见失败类即 RFC 9457 problem 声明，端点 `error:` 直接列出，无映射表；中文文案写进 `detail`/`reason`。失败值不带 `cause`（`atDatabase`/`atDecode` 把原始 `Cause` 打进日志）。drizzle/`effect/sql` 异常折成 `UnavailableError`，解码故障折成 `CorruptError`，`Database.transaction` 保留调用方失败类型；租约丢失返回 `false`。协议专属错误归 relay，不进 `packages/failure`。

span 名等于函数名（`<域>.<动作>`）；`projectId`/`actor`/`scopes` 由授权中间件一次附加，路径标识在 handler 用 `annotateCurrentSpan`。api、relay 与 worker 统一经 `Otlp.layerFromConfig` 导出（按标准 `OTEL_EXPORTER_OTLP_ENDPOINT` 与 `OTEL_*_EXPORTER=otlp` 配置）；入口中间件校验或生成 `x-request-id` 并写入响应头、日志与 span；`LOG_FORMAT=json` 切换结构化日志，`/ready` 检查数据库连通性。

## 授权

identity 只判会话与 token 有效性，资源可达性由 api 判定。Bearer 优先、无则回落会话 cookie；用户 token scope 与组织角色取交集，组织 token 只读；项目可见性按团队（owner/manager 不限，billing 无 issue 权限）。组织级读模型在 handler 内算可读项目，不复用 `:projectId` 中间件。项目删除为软删，采集与 API 同时失效。

## 控制台设置

沿用 Sentry 两层侧边栏（组织 / 项目 / 账户），路由去掉 org slug，项目用不可变 `projectId`；入口集中在 `apps/console/src/layout/nav.ts`。偏差：无项目星标、右列用所属团队代替事件量、搜索本地过滤、通用设置显式保存（单值开关点完即存）。

## 事件、事实流与保留

接收时间与项目配置快照在入口固化，重试不替换。重复事件由业务事务回滚保不重复计数；`ingest_inbox` 去重窗口不长于事件保留期。正文、事件索引、span、`issue_occurrences`、`event_counted` 与 `ingest_outcomes` 按 `EVENT_RETENTION_DAYS` 同 cutoff 清理（先删索引再删正文）；Issue 行与动作事实不过期。落库正文带 `raw.version`；归组规则变更须换 `GROUPING_STRATEGY`。

事实流（`issue_action_log`）在业务写入同事务追加，消费侧用数据库时钟 `COMMIT_WINDOW_SECONDS` 窗口补偿提交顺序，游标只比较 `id`；动作事实按 `(project_id, idempotency_key)` 去重，永久保留，唯一更新场景是 Issue 合并迁移归属。

## Trace 与性能问题检测

transaction 落 `event_node` 正文与 `spans` 投影（唯一键 `(project_id, trace_id, span_id)`）；错误经合法 16 位十六进制 `span_id` 关联 trace。聚合与列表照 Sentry 语义以 Postgres 实时查询实现，不引入 Snuba/EAP、动态采样与 WFE Detector。worker 在新 transaction 事务内运行 8 类 DB/HTTP/前端纯函数检测器（沿用 Sentry 默认阈值），命中归组写入 `issues`（`issue_category = 'performance'`）与 `issue_occurrences`（按 `(project_id, issue_id, event_id)` 幂等去重、携带 span 证据）。

## 告警与评论

告警求值在 worker 独立消费事实流，规则只对创建之后的事实生效；命中按 `(rule_id, issue_id, event_id)` 唯一，与投递任务同事务写 `notification_outbox`，外部请求由投递消费者发出。

评论归入 Issue 活动/协作子系统，不建独立包或独立表；将来正文作可变 Note，事实流追加引用事件，通知与同步经 outbox 接入。

## 用量、配额与查询

每次接入判定落一条 `ingest_outcomes`，不预聚合，限流与用量同源。error（含 `default`）与 transaction 分别按 `projects.event_quota_per_hour` / `transaction_quota_per_hour` 自然小时独立计数限流，超限返回 429 与对应类别 `X-Sentry-Rate-Limits`；修改配置递增 `config_revision`。用量查询对齐 Sentry `stats_v2` 支持 `category` 过滤与分组（`default` 归入 `error`），时间桶用 `date_bin` 现算。

时间过滤统一半开区间 `[start, end)`；改任一处同步游标与次级排序。迁移统一在根 `drizzle/`；并发不变量由数据库约束承载，Schema 只做边界解码。外部通知一律经事务 Outbox 发布。
