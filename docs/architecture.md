# 架构

## 包边界

- `apps/worker` 持有事件处理编排：领取、并发、超时与重试策略；单次 delivery 的跨领域事务在 `event_manager.ts`。
- `packages/events` 只放事件词汇与纯逻辑（归一化、描述、归组），不依赖存储包。
- `packages/eventstore`、`issues`、`identity`、`projects`、`inbox`、`alerts`、`artifacts`、`releases` 各自持有领域与存储；PostgreSQL 实现留在包内，连接与迁移由应用装配。包统一四个出口：根入口只放 Effect Schema、Brand ID、枚举与纯函数；`./service` 放 `Context.Service` 端口与服务端用例类型；`./db` 放数据库 Layer 与需直接触库的运维操作；`./db/schema` 放 Drizzle 表定义。依赖单向：模型 ← 服务 ← 表 ← 存储实现，浏览器与契约只依赖根入口。
- `packages/symbolication` 只有纯函数：帧加 debug id 与一个取 bundle 的回调，输出还原帧与诊断码，不做 IO；`packages/artifacts` 负责 zip、清单、索引与保留，向上提供回调需要的数据。
- `packages/failure` 是失败词汇本身：9 个客户端可见的失败类同时是对外 problem、队列重试依据与 `last_error` 记录；`packages/wire` 只在服务端与浏览器之间共享线格式（游标、用量桶）；`packages/contract` 只描述对外形状与错误，可在浏览器执行。
- `apps/ops` 只做运维命令入口，领域操作留在包内。
- `packages/testing` 只是测试基础设施：数据库隔离、冻结语料读取；只能出现在 `devDependencies` 中，生产代码不得依赖。

## 错误映射

客户端可见的失败类就是 problem 声明（`HttpApiError.Problem` 子类，`type`、状态码、英文 `title` 随类走），端点 `error:` 直接列出，由框架序列化，没有查表投影。中文文案由产生处写进 `detail`/`reason`。失败值不带 `cause`：`cause` 是事件的属性，在折口 `atDatabase`/`atDecode` 里随 `Cause` 进日志，所以既不进响应也不进 `last_error`。

实现故障不进词汇表：drizzle 与 `effect/sql` 的异常属于 `DatabaseFault`，由 `@watchpost/postgres` 的 `atDatabase` 折成 `UnavailableError`，`Database.transaction` 统一折体内查询故障并保留调用方自有的失败类型；解码/编码故障由 `atDecode` 折成 `CorruptError`。租约丢失不是错误：`complete`/`fail`/`exhaust` 返回布尔，`false` 表示该行已不属于本次领取，worker 记 debug 后放弃，不写 `last_error`、不计 outcome。5xx problem 与未捕获异常经 `ErrorReporter` 进日志，4xx 在框架里已标记忽略，api 与 relay 各装一个。

协议专属错误（解帧、载荷映射、协议版本、体积、配额）属 relay 的词汇，各自独立的 problem 类，不进 `packages/failure`。

## 可观测性

span 名等于函数名（`issues.setStatus`、`alerts.retryDelivery`），不另起自定义 span。`projectId`、`actor`、`scopes` 由授权中间件一次加上，端点自己的路径标识在 handler 里用 `annotateCurrentSpan` 加。

导出走 `effect/observability` 的 `OtlpTracer.layerFromConfig`，标准 `OTEL_EXPORTER_OTLP_ENDPOINT` 与 `OTEL_TRACES_EXPORTER=otlp` 同时存在才导出，采样与批量参数全走 `OTEL_*`，代码里没有开关分支。

## 授权

identity 只判会话与 token 有效性，资源可达性由 api 中间件判。会话与 Bearer 同一入口，token 优先；只有会话时 scope 由组织角色推导，用户 token 的 scope 与角色权限取交集，组织 token 用自己的只读 scope。

项目可见性按团队：owner 与 manager 不受团队限制，其他角色必须有项目所属团队之一；billing 没有 issue 权限。采集 key 只授权上报，不进入这套 scope。组织级读模型（项目列表、组织用量）在 handler 内算可读项目集合，不复用绑定 `:projectId` 的中间件。

项目删除是软删，采集与 API 同时失效，事件、Issue 与 key 行留给清理。

## 控制台设置

设置沿用 Sentry 的两层侧边栏：主导航放范围（组织 / 项目 / 账户），二级导航放入口。路由去掉 org slug 段，项目用不可变的 `projectId`：`/settings/organization/*`、`/settings/projects/:projectId/*`、`/settings/account/*`。每个范围只有一个 `$section` 占位路由，未实现的入口共用它，导航分组与文案集中在 `apps/console/src/layout/nav.ts`。

已知偏差：项目列表没有置顶星标，右列用所属团队代替 Sentry 的事件量迷你图；搜索是本地过滤；通用设置用显式保存按钮（单值开关仍是点完即存）。Client Keys、个人令牌、新建项目都按面板式布局，不搬 Sentry 的空壳分页。

## 事件生命周期与保留

接收时间与项目配置在入口固化，重试不替换。重复事件由业务事务回滚保证不重复计数，`ingest_inbox` 的去重窗口不能长于事件保留期：更长时重复上报会被去重抛弃，正文无法回写。

失败码是持久化的外部分类，是否重试由 worker 的 `RETRYABLE` 决定；未知错误记为 `Defect`，不重试。次数耗尽不是失败种类：`exhaust` 只把行改成 `failed` 并保留最后一次真实失败，耗尽本身记 outcome 的 `attempts_exhausted`。

正文与索引行按同一保留期清理，基准是接收时间而不是事件自带的时间戳，SDK 时钟错误不会让正文提前消失。先删 `events` 索引行再删正文，一次 sweep 内两侧 cutoff 相同，不会出现列表还在、详情打不开。Issue 行不过期，窗口指标（`period_count`、`user_count`、趋势）来自 `events`，过期后归零；Issue 与 `group_hashes` 不依赖事件行，所以事件过期仍能识别复发。

落库正文带 `version`（`RAW_EVENT_VERSION`）标识存储结构版本。旧正文缺省按初始版本解释，新增字段只追加可选并在读取处给默认值，不改已有字段含义。归组结果以 `strategy` 作为配置版本（值带日期后缀），改归组规则必须换新值，存量 hash 的含义不变。

保留期是 `EVENT_RETENTION_DAYS`，API 通过 `/api/config` 的 `eventRetentionStart` 把边界交给控制台：查询范围早于边界时提示统计不完整，不把截断后的数字当全集。

## 事实流

事实在写入点产生、与业务写入同事务：回滚意味着事实不存在，重复事件不产生事实。Sentry 由 outbox 在提交后落日志，顺序即提交顺序；我们在业务事务内直接落日志，用读者侧的提交窗口补偿——消费者只读早于 `COMMIT_WINDOW_SECONDS` 的事实，窗口基准取数据库时钟（`now()`），不受应用与数据库时钟漂移影响，游标因此不会越过尚未提交的行。

两个消费者共用同一份事实：`action_consumer.ts` 只打日志并推进游标，`alert_consumer.ts` 用编号 `alerts` 的游标做规则求值。Issue 详情页时间线也直接读事实流，排除 `event_counted`，按毫秒截断的 `occurred_at` 与 `id` 倒序分页；历史 `issue_activities` 以 `activity:{id}` 幂等键回填为 `status_changed` 事实（已存在的同义事实跳过），随后删除该表。

Issue 动作事实按 `(project_id, idempotency_key)` 唯一，空键不去重，重试与回填不重复落账。动作事实永久保留、不迁移，唯一例外是 Issue 合并把子 Issue 的事实行归属改到主 Issue；逐事件的 `event_counted` 属于事件量级数据，随事件保留期一起清理。

## Issue 活动与评论边界

评论不按独立功能或独立包建模，也不单独建评论表。Sentry 的评论属于 Issue 活动/协作子系统：正文存在可变 `Activity NOTE`，事实流记 `COMMENT` / `COMMENT_EDIT` / `COMMENT_DELETE` 并只引用 `comment_id`，评论事件同时驱动订阅、通知、收件箱提及、外部 issue 同步与时间线展示。将来做评论时归入 `packages/issues` 的活动/协作域：正文作为可变 Note 存储，事实流只追加评论引用事件，时间线读模型统一解析事实与 Note 当前状态，订阅/通知/收件箱/外部同步经 outbox 端口接入。在通知与收件箱等依赖具备前不做独立评论 CRUD，控制台不放独立评论框。

## 告警

求值不在事件事务里：worker 用独立游标消费事实，规则只对自身创建之后的事实求值。命中写入依赖 `(rule_id, event_id)` 唯一，命中与投递记录同事务落库，外部请求由投递消费者另发。

scope 用 `alert:read` / `alert:write`（Sentry 用一个 `alerts:write` 管读写），owner / manager / admin 可写，member 只读，billing 没有。自动重试与人工重试共用 `WORKER_DELIVERY_MAX_ATTEMPTS`，投递消费者不读 ingest 的次数上限。

## 采集用量与限流

接入侧的每次判定都落一条 `ingest_outcomes`（接收、限流、非法、SDK 自报丢弃），分类与结果词汇照 Sentry 的 outcome：不在这里预聚合，用量页与限流判断都从这张表读，避免两套口径。

配额是项目数据 `projects.event_quota_per_hour`，按自然小时统计已接收数量；超限返回 429 并带 `X-Sentry-Rate-Limits`。没有独立的配额计数器：单库单项目量级下比多一个会漂移的计数源更可靠。item 级限制是数量上限与体积上限，超限整包 400，不静默丢弃。用量保留期沿用事件保留期。

## 用量读模型

照 Sentry 的 `stats_v2` 形状实现 `GET /api/organizations/:organizationId/usage`：`groupBy` 取 `outcome` / `reason` / `project`，返回 `intervals` 与每组的 `series` + `totals`，不为项目表扇出多次请求。可见性沿用项目列表的判定，先算可读项目 id 再过滤 `ingest_outcomes`。

时间桶在查询时用 `date_bin` 开，不建预聚合表：本仓库只有原始表，`intervalSeconds` 由客户端按粒度给，下限 1h。前端口径照 Sentry 的 `mapSeriesToChart`。

## 查询与时间边界

时间过滤统一为半开区间 `[start, end)`；事件列表、Issue 统计与趋势分桶使用同一约定，改动任一处都要同步游标与次级排序。Issue 的 last_seen 会变，跨页查询不提供快照保证。

迁移统一在根目录 `drizzle/`：单一日志、单一 `__drizzle_migrations` 账本，不保留旧 journal 兼容路径。数据库约束承载并发下的不变量（inbox 状态与次数、Issue 计数与首末时间顺序、配置修订号），领域 Schema 只做边界解码，不替代这些约束。

通知与外部集成一律经事务 Outbox 发布，不在事件事务内发起外部请求。
