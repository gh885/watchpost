# 架构

## 包边界

- `apps/worker` 持有事件处理编排：领取、并发、超时与重试策略；`event_manager.ts` 负责单次 delivery 的跨领域事务。
- `packages/events` 只放事件词汇与纯逻辑（归一化、描述、归组），不依赖存储包。
- `packages/eventstore`、`issues`、`identity`、`projects`、`inbox` 各自持有领域与存储；PostgreSQL 实现留在包内，连接与迁移由应用装配。
- `packages/model` 是跨领域冻结词汇（ID、游标、搜索词法、失败码）；`packages/contract` 只描述对外形状与错误，可在浏览器执行。
- `apps/ops` 只做运维命令入口，领域操作留在包内。
- 当前阶段目标与已知缺口只记在 [路线图](roadmap.md)，其它文档不复述。

## 错误映射

失败的种类冻结在 `packages/model`：`FailureCode` 的每个值对应一个错误类（`NotFoundError`、`UnavailableError`、`CorruptError`…），字段就是该种类的载荷，`detail` 是唯一的自由文本，`cause` 只进日志。每个类的 `code` 固定成字面量，所以持久化与重试仍按粗粒度 code 判定；`code` 只在进程内判定，不进 problem 响应。

领域包按自己会产生的种类声明联合（`IngestError = CorruptError | LeaseLostError | UnavailableError`），服务签名不变；把 `unknown` 收敛成联合时写 `instanceof` 守卫。

客户端可见的失败类同时就是 problem 声明：`UnauthenticatedError`…`DefectError` 继承 `HttpApiError.Problem`，`type`、状态码与 `title` 固定在类上，`title` 是稳定的英文摘要，与协议专属 problem 一致，中文文案由产生处写在 `detail` 或 `reason` 上；端点 `error:` 直接列出这些类，由框架序列化，没有查表投影。协议专属错误（relay 的解帧、版本、体积、配额）另立 problem 类，不进通用词汇。`cause` 不在 schema 里（放进扩展字段会被序列化），只能经 `unavailable(cause)`/`corrupt(cause)` 附加，且只接真实异常；id、slug 这类上下文走 `detail`、`reason` 或 span 属性，不塞进 `cause`。5xx problem 与未捕获异常经 `ErrorReporter` 进日志（4xx problem 在框架里已标记忽略），api 与 relay 各装一个 reporter。

`ClientFailureCode` 只列客户端可见的种类：`LeaseLost`、`SqlError` 是内部种类，不是 problem，必须在产生处或边界折成 `UnavailableError`：数据库事务在 `@watchpost/postgres` 的 `Database.transaction` 里折 `SqlError`，relay 用 `asClientFailure` 折；领域包的 postgres 适配层用同一个包的 `toUnavailable`/`toCorrupt` 折驱动与解码异常，所以适配层以外不再出现 `cause` 组装。`LeaseLostError` 只留在 worker 面向的队列方法签名里，api 的读路径不返回它。视图的分页、配额等内部信息同理不进 problem。

relay 的请求校验错误（解帧、载荷映射、协议版本、体积、配额）属协议词汇而非领域失败，各自独立的 `type`：`envelope-invalid`（`code`、`offset`）、`payload-invalid`（`reason`）、`unsupported-protocol-version`（`version`）、`payload-too-large`（`limit`）、`rate-limited`（`limit`、`retry_after`）。

持久化只保留 `code`、`detail`、`reason`（`FailureSchema`），与 problem 的扩展字段解耦。

## 可观测性

span 名等于函数名，形如 `issues.setStatus`、`alerts.retryDelivery`，和 `Effect.fn` 的名字一致，不另起自定义 span。`projectId`、`actor`、`scopes` 这类跨端点属性由授权中间件一次加上；端点自己的 `issueId`、`eventId` 等参数在 handler 里用 `annotateCurrentSpan` 加。

导出走 `effect/observability` 的 `OtlpTracer.layerFromConfig`，不引 `@effect/opentelemetry`：标准 `OTEL_EXPORTER_OTLP_ENDPOINT` 与 `OTEL_TRACES_EXPORTER=otlp` 同时存在才导出，采样、批量、压缩全走 `OTEL_*`，因此部署侧开关是环境变量，代码里没有分支。

## 授权

授权分两层：identity 只判会话与 token 有效性，资源可达性由 api 中间件判。会话与 Bearer 同一入口，token 优先；只有会话时 scope 由组织角色推导，用户 token 的 scope 与角色权限取交集，组织 token 直接用自己的只读 scope。

项目访问按团队过滤：owner 与 manager 不受团队限制，其他角色必须有项目所属团队之一；billing 无 issue 权限。采集 key 只授权上报，不进入这套 scope。组织的 `project` 语句决定 `project:read` 与 `project:write`，会话用户由角色推导，用户 token 与角色取交集。

项目删除是软删（`enabled = false`），采集与 API 同时失效，事件、Issue 与 key 行留给后续清理；唯一索引只在启用行上生效，删除后可以用同一个 slug 重建。

用户自助签发的 token 只认会话，Bearer 请求不能再签发或吊销 token；scope 可以随便申请，但每次请求都会与用户当前角色取交集，降权即时生效。挂项目的 token 在入口用团队过滤校验一次。

采集 key 的 DSN 用部署配置 `INGEST_URL` 拼成 `scheme://public_key@host/project_id`，对应 Sentry 的公开 DSN。轮换靠「建新 key + 停用旧 key」，不提供原地换 key 的端点；停用最后一个 key 等同于停止上报，与 Sentry 一样不做保护。

## 控制台设置

设置沿用 Sentry 的两层侧边栏：主导航栏放范围（`组织` / `项目` / `账户`），二级导航栏放该范围的入口。路由形状对齐 Sentry，去掉 org slug 段，项目用不可变的 `projectId` 而不是可改的 slug：`/settings/organization/*`、`/settings/projects/:projectId/*`、`/settings/account/*`。

每个范围只有一个 `$section` 占位路由，尚未实现的入口共用它渲染占位页，不逐个建空文件。导航分组、条目与文案集中在 `apps/console/src/layout/nav.ts`，新增入口先加进这份配置，路径才与侧边栏一致。

页面版式照 Sentry：颜色分三档（页面 `background.secondary`，导航与面板 `background.primary`，分隔线 `border.primary`），面板圆角 6px、表头 12px 大写、行高 57px，顶部栏只放页面标题、主操作留在内容区首行。

面板行是两列网格：左侧标签与说明，右侧控件从版心 48.5% 处开始，行高随控件走（36px 输入框对应 69px 行）。表单输入统一 36px 高、圆角 8px、底色 `rgba(5,0,20,0.2)`。

已知偏差：项目列表没有 Sentry 的置顶星标，行内平台图标直接贴左；行右列 Sentry 是 24h 事件量迷你图，这里改为显示所属团队；搜索是本地过滤而非服务端查询；通用设置项用显式保存按钮，Sentry 是失焦即存（团队与开关这类单值改动仍是点完即存）。

Client Keys 每个 key 一个面板，表头放配置 / 启停 / 删除，正文只有 DSN；Sentry 的 OpenTelemetry、Vercel、Heroku 分页与用量图没有对应能力，不做空壳。个人令牌用面板式表格，列是名称 / 创建时间 / 权限 / 到期；Sentry 还会显示脱敏后的令牌片段，我们只在签发时展示一次明文、不存前缀。新建项目页把平台做成下拉、团队做成复选，Sentry 是带搜索的平台下拉与单选团队。

## 事件处理

未完成任务在租约到期后可重新领取。重复事件在业务事务回滚后确认，不重复计数。接收时间与项目配置在入口固化，重试不替换。

`IngestQueue.complete` 与 `fail` 取调用方事务的 `Db`；worker 在 `Database.transaction` 内完成业务写入与任务确认，两者原子提交。

失败码是持久化的外部分类；是否重试由 worker 的 `RETRYABLE` 决定，未知错误记为 `Defect`，不重试。次数耗尽不是失败种类：终态由 `exhaust` 把行改成 `failed`，`last_error` 保留最后一次真实失败，耗尽本身只进 outcome 的 `attempts_exhausted` 与 metric。

归一化、归组和描述是纯函数。

## 事件存储

事件正文与索引分离：原文压缩后存 `event_node`，语义等同 Sentry 的 nodestore；`events` 只有可查询列与归组结果。读单个事件合并两处，列表不读正文。原文保留 SDK 未声明的字段，视图层直接消费 `raw`，不必每加一个字段就改契约。

正文与索引行按同一保留期清理，基准是接收时间：正文行记 `received_at` 而不是事件自带的时间戳，SDK 时钟错误不会让正文提前消失。清理先删 `events` 索引行再删正文，一次 sweep 内两侧 cutoff 相同，不会出现列表还在、详情打不开。Issue 行不过期，`count` / `first_seen` / `last_seen` 是写入时累计的长期值；窗口指标（`period_count`、`user_count`、趋势）来自 `events`，超出保留期后归零。

`ingest_inbox` 的去重窗口就是它的保留期，不能长于事件保留期：更长时重复上报会被去重抛弃，正文无法回写。命中重复事件时 worker 仍会回写正文，索引行已被清理时则按新事件重新计数。

Issues 与归组身份（`group_hashes`）不依赖事件行，所以事件过期不影响归组和复发识别。`events.user_key` 是用户身份的写入投影，统计只查这一列，不回表正文。

保留期是部署配置 `EVENT_RETENTION_DAYS`（默认 30 天），API 通过 `/api/config` 的 `eventRetentionStart` 把边界交给控制台：查询范围早于边界时提示统计不完整，而不是把截断后的数字当全集展示。项目级保留期待补齐。

删除 Issue 时先按 ingest 的锁顺序锁 `group_hashes` 与 Issue，分批删 `events` 索引行，再删 Issue，活动记录与归组指纹由外键级联删除。指纹一并删除意味着同一错误再次上报会新建 Issue；正文不立即删，由保留期清理回收。

## 回归

Issue 的状态只有 `unresolved`、`resolved`、`ignored`。`resolved` 收到解决之后的事件时自动重开，写一条 `previous=resolved` 的活动记录，`actor_id` 为空表示自动。判定用事件时间而不是接收时间，并要求事件时间比解决时刻晚 5 秒以上：迟到事件不重开，只计数，避免入库顺序改变状态。

Sentry 用 `GroupResolution` 与 `GroupCommitResolution` 记录“在哪个 release 解决”，只在更新 release 的事件上重开。我们没有 release 实体，暂时只要解决时间；接入 release 后按同一规则补上 release 条件。

## 缺失与 null

三层各用各的 sentinel，转换只发生在边界：URL query 与表单只有缺失，契约用 `Schema.optionalKey`，handler 开头用 `Option.fromUndefinedOr` 转成 Option；JSON body 分「缺键」与「显式 null」（`assigneeId: null` 表示取消指派），需要 Option 时用 `OptionFromNullOr`；存储行是 `null`，领域 Schema 用 `OptionFromNullOr` 声明、适配层用 `Option.getOrNull` 写回。裸 `Schema.Option` 会编码成 `{_id, _tag, value}`，不能出现在 wire 上。`Schema.OptionFromOptionalKey` 能让解码直接产出 Option，但类型侧键必填，把 Option 推到浏览器调用点，只在键缺失本身有语义时才用。

## 查询与时间边界

查询的时间过滤统一为半开区间 `[start, end)`；事件列表、Issue 统计与趋势分桶使用同一约定。改动任一处都要同步游标与次级排序，避免重复或漏数。

Issue 的 last_seen 会变化，跨页查询不提供快照保证。

列表查询按职责拆分在 `issues/src/postgres/`：筛选与游标、排序与投影、指标计算分文件；改动游标时必须同时核对排序与次级排序。

迁移统一在根目录 `drizzle/`：单一日志、单一 `__drizzle_migrations` 账本。不保留旧 journal 兼容路径；没有迁移历史的库按空库重建。

数据库约束承载并发下的不变量：`ingest_inbox` 的状态与次数、`issues` 的计数与首末时间顺序、`events`/`projects` 的配置修订号。领域 Schema 只做边界解码，不替代这些约束。

通知与外部集成须通过事务 Outbox 可靠发布，不在事件事务内发起外部请求。事实流已经落地（见下节），投递用 outbox 尚未实现，告警与通知的写入点、表结构在 [路线图](roadmap.md) 第 1 期定稿；在那之前不要在事件事务里直接发外部请求凑合。

## 事实流

`issue_action_log` 记录 Issue 上发生过的动作，只追加、不更新、不迁移。结构对照 Sentry 的 [GroupActionLogEntry](https://github.com/getsentry/sentry/blob/master/src/sentry/issues/models/groupactionlogentry.py) 与 [GroupAction](https://github.com/getsentry/sentry/blob/master/src/sentry/issues/action_log/types.py)：行上存类型、来源、操作者与载荷，载荷按类型的联合类型定义，不使用开放式字典；类型的含义不再改，只新增成员。

行上没有指向 Issue 的外键，Issue 删除后事实仍在，消费者才能解释“这条 Issue 已经不在了”。代价是 Issue 删除不会带走事实，清理口径要单独定，目前不清理。

事实的规范顺序是 `(occurred_at, id)`，`id` 是自增序列。`occurred_at` 是写入日志的时刻，不是事件发生时刻——后者在载荷里，与 [GroupAction 对双时间戳的取舍](https://github.com/getsentry/sentry/blob/master/src/sentry/issues/action_log/types.py) 一致。Sentry 由 outbox 在提交后落日志，顺序即提交顺序；我们在业务事务内直接落日志，用读者侧的提交窗口补偿：消费者只读取早于 `COMMIT_WINDOW_SECONDS` 的事实，游标因此不会越过尚未提交的行。

事实在写入点产生，与业务写入同事务：事件计入、Issue 新建、自动回归在 `issues.record` 内发布，状态、优先级、负责人与删除在对应写操作内发布。回滚意味着事实也不存在；重复事件不产生事实，因为它没有新的计入。

目前只有一个消费者，只打日志并推进游标，`apps/ops` 的 `action-log dump|reset` 用于查看与重放。`issue_activities` 仍是 Issue 详情页的展示数据，与 `status_changed` 事实重复；收敛方向是展示面改读事实流后删掉 `issue_activities`。

## 告警

规则、状态与命中分三张表，对照 Sentry 的 [Detector](https://github.com/getsentry/sentry/blob/master/src/sentry/workflow_engine/models/detector.py)、[DetectorState](https://github.com/getsentry/sentry/blob/master/src/sentry/workflow_engine/models/detector_state.py) 与 [WorkflowFireHistory](https://github.com/getsentry/sentry/blob/master/src/sentry/workflow_engine/models/workflow_fire_history.py)：`alert_rules` 存条件与节流窗口，`alert_rule_states` 只为节流保存最后命中时间，`alert_hits` 是只追加的命中事实。

条件是单一封闭联合，首期支持新 Issue、回归与事件次数：次数条件在窗口内**严格大于**阈值才触发，与 Sentry 一致；窗口每次从事实流按 `(issue_id, occurred_at)` 现算，不维护累计计数器，避免统计口径与事件保留期打架。

求值不在事件事务里：worker 用编号 `alerts` 的游标独立消费事实流，与只打日志的消费者共享同一份事实。规则只对自身创建之后的事实求值，启用前的历史不补发。节流按 `(规则, Issue)` 记最后命中时间，窗口内不重复命中。

`(rule_id, event_id)` 唯一，一个事实对一条规则只记一次命中；重复求值不会重复记账。

命中与投递在同一事务里：写入 `alert_hits` 后按规则的动作逐条写 `notification_outbox`，不在这里发外部请求。投递由 worker 的另一个消费者领取，租约与失败语义照抄 ingest 的 inbox：租约到期可重领，重试间隔按 `2^attempts` 退避并有上限，次数耗尽记为 failed 并保留 `last_error`。

通知体在写 outbox 时渲染好，重试不重新查库；同一命中同一动作只入队一次（`(hit_id, action_index)` 唯一）。投递带 `x-watchpost-delivery` 头作为投递 id，接收方据此去重。不签名：与 Sentry 的 issue alert webhook 一致，边界由接收方校验投递 id 与来源。

webhook 地址不做网段限制，自托管部署需要自己限制出站；跨网段回调由部署方负责。

规则读写走项目级端点，形状对照 Sentry 的 `ProjectRulesEndpoint`（`api/endpoints/project_rules.py`）：列表返回该项目的全部规则（含已停用），`PUT /alert-rules/:ruleId` 整条替换，不提供局部 patch。Sentry 的规则是条件数组 + `actionMatch`，我们是单一条件，所以没有 `actionMatch`；`enabled` 是规则自己的列而不是 Sentry 的 `AlertRule` project 关联上的状态。消费者读的 `rules()` 只返回启用中的规则，列表端点另走 `allRules()`，两条路径不复用同一个过滤。

Scope 用 `alert:read` / `alert:write`，Sentry 是 `alerts:write` 一个 scope 管读写；角色映射里 owner / manager / admin 可写，member 只读，billing 没有。契约层只从 `@watchpost/alerts/model` 取 schema，不从包根取，否则 drizzle 会进浏览器依赖图。

控制台账单把规则的条件、节流、动作与最近命中放在一张列表里，命中记录单独列出（时间 / 规则 / Issue / 观测值），投递记录再单独一块（状态 / 目标 / 尝试次数 / 最后错误，按状态筛选），不做 Sentry 的「规则详情 + 命中图表」两级页面。

投递记录读的是 `notification_outbox` 本身，不另建读模型：`alert_hits` 提供 `project_id`，读取时按它连表过滤可见性。手动重试只接受 `failed`，把行改回 `pending` 并把 `attempts` 归零——人工介入意味着重新给一份完整的重试预算；`pending` / `processing` 的投递重试返回 404，不重排也不抢占租约。Sentry 没有对应入口：它的告警通知在触发链里同步发出，没有可重试的队列表。

自动重试与人工重试共用一个上限 `WORKER_DELIVERY_MAX_ATTEMPTS`（默认 5），`deliveryConsumer` 只读这一项，不读 ingest 的 `WORKER_MAX_ATTEMPTS`。

尚未实现：邮件渠道、environment 过滤、用户数阈值、命中记录的过滤与分页、投递记录的批量重试。

## 采集用量与限流

接入侧的每次判定都落一条 `ingest_outcomes`：接收、限流、非法（`invalid_event`、`too_many_items`）、SDK 自报丢弃。结构对照 Sentry 的 outcome 词汇（`src/sentry/utils/outcomes.py` 的 `Outcome` 与 `DataCategory`）：分类 + 结果 + 原因 + 数量，不在这里做预聚合。用量页与限流判断都从这张表读，避免两套口径。

配额是项目数据 `projects.event_quota_per_hour`，按自然小时统计当前小时已接收数量；超限返回 429，带 `X-Sentry-Rate-Limits: <retry_after>:error:project:quota_exceeded`，同时记一条 `rate_limited`。计数直接查 `ingest_outcomes`，没有独立的配额计数器：单库、单项目量级下比多一个会漂移的计数源更可靠。

`client_report` 在限流判断之前处理：SDK 自己丢弃的事件照样要能记账，否则「为什么没出现」在最需要回答的时候反而没有数据。只有包含 event item 的 envelope 才走配额判断。

item 级限制目前是数量上限（100）与事件体积上限（1 MiB，信封总体上限同为 1 MiB）；单 item 体积上限要等附件与更大信封进来才有意义。超限结果是整包 400，不静默丢弃。

用量保留期沿用事件保留期，由 worker 的清理任务一并删除。

## 用量读模型

控制台用量页对应 Sentry 的 `/settings/:orgId/stats/`（`static/app/views/organizationStats/`）。Sentry 的读接口只有一个：`GET /organizations/:org/stats_v2/`，靠 `groupBy` 出两种视图——图表按 `outcome`+`reason` 取时间序列，项目表按 `project`+`outcome` 只取 totals（`organization_stats_v2.py` 在 `project_id` 进 groupBy 时跳过 timeseries）。本仓库照这个形状实现 `GET /api/organizations/:organizationId/usage`：`groupBy` 限定 `outcome` / `reason` / `project`，返回 `intervals` 与每个分组的 `series` + `totals`。

没有按项目扇出多次请求：扇出表达不出「一个读模型换分组」，也拿不到组织级汇总。项目可见性沿用 `listProjects` 的判定（组织角色 + team 归属），先算出可读项目 id 集合再过滤 `ingest_outcomes`，不复用 `Authorization` 中间件——它把项目 id 绑在路由参数上。

时间桶在查询时用 `date_bin` 开，不建预聚合表：Sentry 有小时级 rollup 表与原始表两条路径（`_outcomes_dataset`），本仓库只有原始表，`intervalSeconds` 由客户端按粒度阶梯给（24h/7d 用 1h，30d 用 4h），下限 1h。

前端的口径照抄 Sentry 的 `mapSeriesToChart`：`abuse` / `cardinality_limited` 归入 `rateLimited`，`total` 不含 `client_discard`，`client_discard` 序列默认不在图例里、由开关打开。页面状态（区间、累计/分段、是否显示客户端丢弃）放 URL，对齐 Sentry 的 `PAGE_QUERY_PARAMS`。
