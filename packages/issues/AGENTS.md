# issues

GroupHash 行在调用方事务中锁定，再创建或定位 Issue。record 与事件插入、任务确认必须同事务，重复事件由回滚保证不重复计数。缺失的位置与级别不覆盖已有值。

resolved 的 Issue 收到解决之后的事件时重开为 unresolved 并写 `issue_regressed` 事实，`actor_id` 为空表示自动回归；解决时间取 `status_changed` 到 resolved 的最大 `occurred_at`。基准是事件时间而非接收时间，5 秒宽限避免与并发解决抢跑；迟到事件不重开，与 [Sentry `_handle_regression`](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 一致，不按接收顺序改判。状态修改先锁定 Issue，事实同事务写入；相同状态不新增事实，操作者取授权上下文。

「在下一个 Release 中解决」写一行 `group_resolutions`：`anchor_at` 是解决时刻，重开闸门比较事件所属 Release 的创建时间与它。比闸门旧或压根没有 Release 的事件不重开，与 [Sentry `GroupResolution.has_resolution`](https://github.com/getsentry/sentry/blob/master/src/sentry/models/groupresolution.py) 一致；Sentry 用 semver 与 finalized 顺序，这里只按 Release 创建时间，语义差别记在 [路线图](../../docs/roadmap.md)。闸门之外才轮到原有的 5 秒宽限，两层判断互不替代。Issue 转为非 resolved 时删除该行，唯一索引用 `issue_id`。

删除按 ingest 的锁顺序：先锁 `group_hashes` 再锁 Issue，分批删事件索引行，最后删 Issue，归组指纹随外键级联删除。指纹被删意味着同一错误再上报会新建 Issue；事实流保留，正文交给保留期清理。

归组与描述规则不在这里。列表查询分模块（指标、筛选与游标、排序与投影），游标、排序主键与次级排序必须一起改。

`issue_action_log` 是 Issue 的事实流：除合并迁移归属外只追加、不更新、不随 Issue 删除。行上没有外键，Issue 删除后事实仍在，消费者才能解释「这条 Issue 已经不在了」。载荷按 `IssueActionSchema` 的联合类型写死形状，类型的含义不可改、只能新增成员，因为存量行不会迁移。动作事实按 `(project_id, idempotency_key)` 唯一（空键不去重），重试与回填不重复落账；动作事实永久保留，逐事件的 `event_counted` 随事件保留期清理。回填历史活动用 `activity:{id}` 键、`source` 为 `backfill`，迁移已停写并删除 `issue_activities`。

`occurred_at` 是写入日志的时刻而不是事件发生时刻，事件时间在载荷里；提交窗口按数据库时钟计算，不用应用时钟。消费者游标只按 `id` 比较与排序，`occurred_at` 不参与：Postgres 时间戳是微秒精度，而游标要经 JS `Date` 往返只能到毫秒，按 `(occurred_at, id)` 比较会让 `...0245` 永远大于裁剪后的 `...024`，消费者无限重读同一批（表现为日志刷屏、CPU 空转，命中被唯一索引挡掉所以数据上看不出重复）。`action_log_cursors.occurred_at` 只是给人看的。

Issue 详情时间线走 `ActionLog.listForIssue`：过滤 `event_counted`，按 `date_trunc('milliseconds', occurred_at)` 与 `id` 倒序分页，游标 `IssueActivityCursorSchema` 保存毫秒时间与 action id，同一毫秒内用 `id` 继续比较，避免微秒被 JS `Date` 裁掉后重读或漏读。回填的历史事实保留原 `occurred_at`，所以时间线顺序不能用 `id` 代替。Issue 的规范 Schema 与枚举词汇只在根入口，`./service` 与 `./db` 不供前端使用。

评论不按独立功能、独立包或独立表建模。评论在 Sentry 里属于 Issue 活动/协作子系统，依赖时间线、订阅、通知、收件箱提及与外部 issue 同步；将来做评论时正文作为可变 Note 存储，事实只追加引用事件，时间线统一解析，通知与外部同步经 outbox 端口接入。在这些依赖具备前不做独立评论 CRUD，也不放独立评论框。

合并只接受同一项目的 error 类型 Issue，主 Issue 按首次出现更早、次数更多、id 更小选出，与 Sentry `issues/merge.py` 一致。子 Issue 的事件、指纹、事实流记录与 Release 关联移到主 Issue，写入 `issue_merges` 快照（指纹、Issue 字段与 Release 归属）和 `issue_redirects`（旧 id 指向主 Issue），然后删除子 Issue；事实迁移同步更新 `issue_id` 列与载荷里的 `issueId`，是事实流唯一会更新已有行的场景，与 Sentry `merge_objects` 移动 `GroupActionLogEntry` 一致。主 Issue 的计数、首末出现与代表字段取合并后的聚合结果。旧 id 的读取端点先经 `issue_redirects` 链解析，链上限 8 跳。

取消合并按快照重建新 id 的 Issue，恢复合并前的状态、优先级与负责人，把快照指纹对应的事件与指纹移回，并把旧 id 重定向到新 Issue；不回迁已并入主 Issue 的历史事实，新 Issue 只记 `issues_unmerged` 事实。主 Issue 按剩余事件重算计数、首末出现与代表字段。与 Sentry 不同：Sentry 新建目标 Issue 继承源 Issue 状态；这里恢复子 Issue 合并前的分诊状态。Release 归属按合并时快照恢复，不反推合并期间主 Issue 新事件带来的 Release 行。合并与取消合并各写一条 `issues_merged` / `issues_unmerged` 事实。

归档条件记在 Issue 行的 `ignore_*` 字段上，不单独建表：`ignore_until`、`ignore_count`、`ignore_window`、`ignore_user_count`、`ignore_user_window` 与无窗口条件所需的基线快照 `ignore_state`（归档时的 `timesSeen` / `usersSeen`）。Sentry 用独立的 `GroupSnooze` 行与缓存，这里单库事务内直接读写 Issue 行，删除与合并的级联天然成立；有窗口的条件按事件表的时间窗口实时统计，不设额外计数器。

事件到达时在更新 Issue 的同一事务里判断归档条件，命中即转为 `unresolved`、清空条件并写无操作者 `status_changed` 事实（`source` 为 `ingest`）。按持续时间的到期由 worker 定期扫描 `ignore_until` 自动流转（`source` 为 `system`），不依赖新事件到达。手动转为非 `ignored` 状态时清空条件；已忽略 Issue 再次归档会覆盖旧条件。合并快照保存 `ignore_*` 字段，取消合并时恢复。暂不支持 Sentry 的「Until escalating」周预测，记在[路线图](../../docs/roadmap.md)。

Issue 搜索语法直接使用 `@sentry/search-syntax` 的语法解析器，校验转换器对齐 Sentry Issue 搜索前端解析器：否定用 `!`，非法枚举、缺失值、未闭合/非法引号、空列表项、非法数值/日期、非法 `has` 值与解析错误都会产出诊断并返回 400，不再静默丢弃。Sentry 上游 Issue 搜索禁用 `AND`/`OR`，这里按路线图放开布尔组合与括号，按 `AND` 高于 `OR` 构建表达式树，`!` 仍只作用于单个筛选项；SQL 在 `issue/postgres/list/conditions.ts` 按树组合，避免拆平成字段数组后丢失括号优先级。

搜索字段分三类：Issue 字段（`is`、`status`、`level`、`priority`/`issue.priority`、`assigned`、`times_seen`、`user_count`、`first_seen`/`age`、`last_seen`/`date`）、事件属性（`environment`、`release`、`has`）与事件标签。`times_seen` 对应 Issue 累计计数，`user_count` 对 Issue 事件实时统计 distinct `user_key`（别名 `userCount`/`affectedUsers`/`users_seen`）；相对日期以查询窗口结束时间为基准。事件标签在 ingest 时从原始事件 `tags`（对象或 pair 数组）提取并在 `events.tags` 中按小写键保存，内置标签键（`environment`、`release`、`user`、`browser`、`os`、`device`、`url`、`transaction`、`trace`、`platform`、`level`、`interface_type`）走事件列，其余键查 `events.tags`；`has:` 只检查事件属性/标签，不代表 Issue 列非空。控制台复用同一解析结果在 token 与搜索框下展示错误，搜索栏的字段/标签值/标签键建议通过 `listTagValues` 与 `listTagKeys` 获取。存量事件在 `events.tags` 上线前未回填，缺口记在[路线图](../../docs/roadmap.md)。

Issue 详情页的事件搜索独立于 Issue 搜索，使用 `search/events.ts` 的解析器与 AST：禁用自由文本，拒绝 Issue 专有字段（`is`、`status`、`priority`、`assigned`、`times_seen`、`user_count`、`first_seen`、`last_seen` 等），只接受事件投影列、时间字段、`has` 与事件标签；`tags[key]` 强制走原始标签，简单键优先解析为内置事件字段。时间字段用 `timestamp`/`time`/`date`，相对日期同样以查询窗口结束时间为基准；枚举校验只覆盖 `level` 与 `event.type`。控制台复用同一个 `SearchBar`，通过 `parseQuery` 注入事件解析器，诊断文案与 Issue 搜索共用 `search-errors.ts`。

事件搜索 AST 由 `@watchpost/eventstore` 的 `events/search-conditions.ts` 编译为单行 SQL 条件，`list` 与 `selectIssueEvent` 都应用同一条件，因此详情页的 first/latest/previous/next 与「所有事件」表遵循同一筛选结果；非法查询在服务端返回 400。控制台在查询变化时清除 `eventId` 并重置分页，诊断存在时不发事件请求、显示错误状态。事件搜索只覆盖 `events` 投影列与标签，正文里的 SDK、HTTP、堆栈等未索引字段不可查，自由文本也不支持，缺口记在[路线图](../../docs/roadmap.md)。
