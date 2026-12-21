# 架构

## 包边界

- `apps/worker` 持有事件处理编排：领取、并发、超时、重试与单次 delivery 的跨领域事务（`event_manager.ts`）。
- `packages/events` 只放事件词汇与纯逻辑（归一化、描述、归组），不依赖存储包。
- `packages/eventstore`、`issues`、`identity`、`projects`、`inbox`、`alerts`、`artifacts`、`releases`、`traces` 各自持有领域与存储；连接与迁移由应用装配。包统一四个出口：根入口放 Schema、Brand ID、枚举与纯函数；`./service` 放 `Context.Service` 端口；`./db` 放数据库 Layer 与运维操作；`./db/schema` 放 Drizzle 表定义。依赖单向：模型 ← 服务 ← 表 ← 存储实现，浏览器与契约只依赖根入口。
- `packages/symbolication` 只有纯函数，`packages/artifacts` 负责 zip、清单、索引与保留。
- `packages/failure` 是失败词汇本身：9 个客户端可见失败类同时是对外 problem、队列重试依据与 `last_error` 记录；`packages/wire` 只共享线格式（游标、用量桶）；`packages/contract` 只描述对外形状与错误，可在浏览器执行。
- `apps/ops` 只做参数解析、装配与输出；`packages/testing` 只允许出现在 `devDependencies`。

## 错误映射

客户端可见的失败类就是 problem 声明（`HttpApiError.Problem` 子类，`type`、状态码、英文 `title` 随类走），端点 `error:` 直接列出，无查表投影；中文文案由产生处写进 `detail`/`reason`。失败值不带 `cause`，`cause` 在 `atDatabase`/`atDecode` 里随 `Cause` 进日志，不进响应与 `last_error`。实现故障不进词汇表：drizzle / `effect/sql` 异常折成 `UnavailableError`，解码故障折成 `CorruptError`，`Database.transaction` 保留调用方失败类型。租约丢失返回布尔 `false`，worker 记 debug 后放弃，不写 `last_error`、不计 outcome。5xx 与未捕获异常经 `ErrorReporter` 进日志，4xx 在框架里忽略，api 与 relay 各装一个。协议专属错误（解帧、载荷、版本、体积、配额）属 relay 词汇，不进 `packages/failure`。

## 可观测性

span 名等于函数名（`issues.setStatus`、`alerts.retryDelivery`）。`projectId`、`actor`、`scopes` 由授权中间件一次加上，路径标识在 handler 用 `annotateCurrentSpan` 加。导出走 `OtlpTracer.layerFromConfig`，仅当 `OTEL_EXPORTER_OTLP_ENDPOINT` 与 `OTEL_TRACES_EXPORTER=otlp` 同时存在时导出，采样与批量参数走 `OTEL_*`，代码无开关分支。

## 授权

identity 只判会话与 token 有效性，资源可达性由 api 中间件判。会话与 Bearer 同一入口，token 优先；仅会话时 scope 由组织角色推导，用户 token 的 scope 与角色权限取交集，组织 token 只用只读 scope。项目可见性按团队：owner/manager 不受团队限制，其他角色须属于项目团队，billing 无 issue 权限。采集 key 只授权上报。组织级读模型在 handler 内算可读项目，不复用 `:projectId` 中间件。项目删除是软删，采集与 API 同时失效，数据留给清理。

## 控制台设置

沿用 Sentry 两层侧边栏（组织 / 项目 / 账户），路由去掉 org slug，项目用不可变 `projectId`。每个范围只有一个 `$section` 占位路由，入口集中在 `apps/console/src/layout/nav.ts`。已知偏差：无项目星标，右列用所属团队代替事件量；搜索本地过滤；通用设置显式保存（单值开关点完即存）。

## 事件生命周期与保留

接收时间与项目配置在入口固化，重试不替换。重复事件由业务事务回滚保证不重复计数；`ingest_inbox` 去重窗口不能长于事件保留期。失败码是持久化外部分类，是否重试由 worker 的 `RETRYABLE` 决定；未知错误记 `Defect` 不重试，次数耗尽走 `exhaust` 只记 `attempts_exhausted`。正文、索引行与 span 索引按同一保留期清理，基准是接收时间；先删索引行再删正文，同一 sweep 的 cutoff 相同。Issue 行不过期，窗口指标来自 `events`，过期后归零，Issue 与 `group_hashes` 仍能识别复发。落库正文带 `raw.version`（`RAW_EVENT_VERSION`），旧正文缺省按初始版本；`GROUPING_STRATEGY` 是归组配置版本，改规则必须换新值。保留期是 `EVENT_RETENTION_DAYS`，API 通过 `/api/config` 的 `eventRetentionStart` 把边界交给控制台。

## 事实流

事实在写入点产生，与业务写入同事务；回滚即不存在，重复事件不产生事实。读者侧用提交窗口补偿顺序：消费者只读早于 `COMMIT_WINDOW_SECONDS` 的事实，基准取数据库时钟 `now()`。`action_consumer.ts` 打日志并推进游标，`alert_consumer.ts` 用 `alerts` 游标独立做规则求值。Issue 时间线读事实流，排除 `event_counted`，按毫秒截断的 `occurred_at` 与 `id` 倒序分页。动作事实按 `(project_id, idempotency_key)` 唯一，空键不去重；动作事实永久保留，唯一更新场景是 Issue 合并迁移归属；`event_counted` 随事件保留期清理。历史 `issue_activities` 已按 `activity:{id}` 回填后删除。

## Trace 与 Span

transaction 是 trace 的根 span，不是 Issue：它描述一段操作，带 `start_timestamp`、`transaction` 名称、内嵌 `spans`、`status` 与 `op`；error 仍走 Issue 链路，通过 `trace_id` / `span_id` 关联 trace。两类分开存储与查询：transaction 只写 `spans` 投影与 `event_node` 正文，不创建 Issue；读取按 `project_id` + `trace_id` 聚合并带出关联错误。参考 Sentry `snuba/trace.py`、`interfaces/spans.py`、`search/events/constants.py`、`eap/spans/formulas.py` 与 `api/endpoints/organization_traces.py`，不引入 Snuba/EAP 与动态采样。`spans` 只存 trace 视图与性能聚合需要的投影（含根 transaction 的 `measurements` 与 `user_key`），唯一键 `(project_id, trace_id, span_id)`，写入幂等；完整载荷留在事件正文，并与正文同保留期清理。错误到 span 的关联只接受合法 16 位十六进制 `span_id`。Transaction 聚合列表、性能汇总/Web Vitals/时序趋势、单条 Transaction 明细与 Trace 列表均基于 `spans` 与偏索引实时聚合；跨项目 trace、自定义 Apdex 阈值与性能问题检测未实现，见[路线图](roadmap.md)。

## Issue 活动与评论

评论归入 Issue 活动/协作子系统，不建独立包、独立表或独立评论框。将来正文作为可变 Note 存储，事实流只追加评论引用事件（`COMMENT` / `COMMENT_EDIT` / `COMMENT_DELETE` 与 `comment_id`），时间线统一解析，订阅/通知/收件箱/外部同步经 outbox 接入；在通知与收件箱具备前不做独立评论 CRUD。

## 告警

求值不在事件事务里：worker 用独立游标消费事实，规则只对自身创建之后的事实求值。命中写入依赖 `(rule_id, event_id)` 唯一，命中与投递记录同事务落库，外部请求由投递消费者另发。scope 用 `alert:read` / `alert:write`，owner/manager/admin 可写，member 只读，billing 没有。自动重试与人工重试共用 `WORKER_DELIVERY_MAX_ATTEMPTS`。

## 用量与查询

每次接入判定落一条 `ingest_outcomes`（接收、限流、非法、SDK 自报丢弃），不预聚合，用量页与限流同源。配额是项目数据 `projects.event_quota_per_hour`（`error`/`default`）与 `projects.transaction_quota_per_hour`（`transaction`），经 `GET/PATCH /api/:projectId/config` 或 `ops` 读写（修改递增 `config_revision`）；按类别在自然小时内各自统计已接收数量，超限返回 429 与对应类别的 `X-Sentry-Rate-Limits`，互不阻塞，无独立计数器。item 数量与体积上限超限整包 400。用量保留期沿用事件保留期。`GET /api/organizations/:organizationId/usage` 与 `GET /api/:projectId/usage` 照 Sentry `stats_v2` 形状支持 `category` 过滤与 `groupBy=category`（`default` 归入 `error`），时间桶在查询时用 `date_bin` 开，下限 1h。

时间过滤统一半开区间 `[start, end)`；事件列表、Issue 统计与趋势使用同一约定，改任一处同步游标与次级排序。迁移统一在根 `drizzle/`，单一日志与账本；数据库约束承载并发下的不变量，Schema 只做边界解码。通知与外部集成一律经事务 Outbox 发布。
