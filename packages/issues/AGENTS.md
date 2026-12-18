# issues

GroupHash 行在调用方事务中锁定，再创建或定位 Issue。record 与事件插入、任务确认必须同事务，重复事件由回滚保证不重复计数。缺失的位置与级别不覆盖已有值。

resolved 的 Issue 收到解决之后的事件时重开为 unresolved 并写活动记录，`actor_id` 为空表示自动回归。基准是事件时间而非接收时间，5 秒宽限避免与并发解决抢跑；迟到事件不重开，与 [Sentry `_handle_regression`](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 一致，不按接收顺序改判。状态修改先锁定 Issue，活动记录同事务；相同状态不新增活动，操作者取授权上下文。

「在下一个 Release 中解决」写一行 `group_resolutions`：`anchor_at` 是解决时刻，重开闸门比较事件所属 Release 的创建时间与它。比闸门旧或压根没有 Release 的事件不重开，与 [Sentry `GroupResolution.has_resolution`](https://github.com/getsentry/sentry/blob/master/src/sentry/models/groupresolution.py) 一致；Sentry 用 semver 与 finalized 顺序，这里只按 Release 创建时间，语义差别记在 [路线图](../../docs/roadmap.md)。闸门之外才轮到原有的 5 秒宽限，两层判断互不替代。Issue 转为非 resolved 时删除该行，唯一索引用 `issue_id`。

删除按 ingest 的锁顺序：先锁 `group_hashes` 再锁 Issue，分批删事件索引行，最后删 Issue，活动记录与归组指纹随外键级联删除。指纹被删意味着同一错误再上报会新建 Issue；正文交给保留期清理。

归组与描述规则不在这里。列表查询分模块（指标、筛选与游标、排序与投影），游标、排序主键与次级排序必须一起改。

`issue_action_log` 是 Issue 的事实流：只追加、不更新、不随 Issue 删除。行上没有外键，Issue 删除后事实仍在，消费者才能解释「这条 Issue 已经不在了」。载荷按 `IssueActionSchema` 的联合类型写死形状，类型的含义不可改、只能新增成员，因为存量行不会迁移。

`occurred_at` 是写入日志的时刻而不是事件发生时刻，事件时间在载荷里。游标只按 `id` 比较与排序，`occurred_at` 不参与：Postgres 时间戳是微秒精度，而游标要经 JS `Date` 往返只能到毫秒，按 `(occurred_at, id)` 比较会让 `...0245` 永远大于裁剪后的 `...024`，消费者无限重读同一批（表现为日志刷屏、CPU 空转，命中被唯一索引挡掉所以数据上看不出重复）。`action_log_cursors.occurred_at` 只是给人看的。

`issue_activities` 只服务详情页展示，事实流服务异步消费；两者当前同时写，收敛方向是展示面改读事实流后删掉前者。Issue 的规范 Schema 与枚举词汇只在根入口，`./service` 与 `./db` 不供前端使用。

合并只接受同一项目的 error 类型 Issue，主 Issue 按首次出现更早、次数更多、id 更小选出，与 Sentry `issues/merge.py` 一致。子 Issue 的事件、指纹、状态活动与 Release 关联移到主 Issue，写入 `issue_merges` 快照（指纹、Issue 字段与 Release 归属）和 `issue_redirects`（旧 id 指向主 Issue），然后删除子 Issue；主 Issue 的计数、首末出现与代表字段取合并后的聚合结果。旧 id 的读取端点先经 `issue_redirects` 链解析，链上限 8 跳。

取消合并按快照重建新 id 的 Issue，恢复合并前的状态、优先级与负责人，把快照指纹对应的事件与指纹移回，并把旧 id 重定向到新 Issue；主 Issue 按剩余事件重算计数、首末出现与代表字段。与 Sentry 不同：Sentry 新建目标 Issue 继承源 Issue 状态；这里恢复子 Issue 合并前的分诊状态。Release 归属按合并时快照恢复，不反推合并期间主 Issue 新事件带来的 Release 行。合并与取消合并各写一条 `issues_merged` / `issues_unmerged` 事实。

归档条件记在 Issue 行的 `ignore_*` 字段上，不单独建表：`ignore_until`、`ignore_count`、`ignore_window`、`ignore_user_count`、`ignore_user_window` 与无窗口条件所需的基线快照 `ignore_state`（归档时的 `timesSeen` / `usersSeen`）。Sentry 用独立的 `GroupSnooze` 行与缓存，这里单库事务内直接读写 Issue 行，删除与合并的级联天然成立；有窗口的条件按事件表的时间窗口实时统计，不设额外计数器。

事件到达时在更新 Issue 的同一事务里判断归档条件，命中即转为 `unresolved`、清空条件并写无操作者活动与 `status_changed` 事实（`source` 为 `ingest`）。按持续时间的到期由 worker 定期扫描 `ignore_until` 自动流转（`source` 为 `system`），不依赖新事件到达。手动转为非 `ignored` 状态时清空条件；已忽略 Issue 再次归档会覆盖旧条件。合并快照保存 `ignore_*` 字段，取消合并时恢复。暂不支持 Sentry 的「Until escalating」周预测，记在[路线图](../../docs/roadmap.md)。

Issue 搜索语法直接使用 `@sentry/search-syntax` 的语法解析器，校验转换器对齐 Sentry Issue 搜索前端解析器：否定用 `!`，`AND`/`OR` 与括号、`is:`/`level`/`priority` 的非法取值、缺失值、未闭合/非法引号、不支持的字段以及空列表项都会产出诊断并返回 400，不再静默丢弃。当前只支持 `is`、`level`、`priority`（别名 `issue.priority`）、`environment`、`assigned` 与自由文本，其余字段即使语法合法也按不支持字段处理；控制台复用同一解析结果在 token 与搜索框下展示错误。Sentry 后端允许任意事件标签与布尔组合，这里因高级搜索尚未落地而收窄，差异记在[路线图](../../docs/roadmap.md)。
