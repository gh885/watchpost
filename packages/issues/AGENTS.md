# issues

GroupHash 行在调用方事务中锁定，再创建或定位 Issue；record 与事件插入、任务确认同事务，重复事件回滚不重复计数；缺失位置与级别不覆盖已有值。

resolved Issue 收到解决之后的事件时重开并写 `issue_regressed`（`actor_id` 空为自动回归）；解决时间取 resolved 后最大 `occurred_at`，按事件时间与 5 秒宽限，迟到不重开，对齐 Sentry `_handle_regression`。改状态先锁 Issue、事实同事务，同状态不增事实，操作者取授权上下文。「在下一个 Release 中解决」写 `group_resolutions`（`anchor_at` 为解决时刻），闸门比较事件 Release 创建时间；比闸门旧或无 Release 不重开，对齐 Sentry `GroupResolution.has_resolution`，与 5 秒宽限互不替代；转非 resolved 删行，唯一索引 `issue_id`。

删除按 ingest 锁顺序：锁 `group_hashes` → Issue，分批删事件索引，删 Issue，指纹外键级联；指纹删除后同错误再报新建 Issue，事实保留，正文交保留期。列表查询分模块（指标、筛选/游标、排序/投影），游标、主键与次级排序一起改。

`issue_action_log` 是事实流：除合并迁移外只追加、不更新、不随 Issue 删除，无外键；`IssueActionSchema` 类型含义不可改只新增；动作按 `(project_id, idempotency_key)` 唯一（空键不去重），永久保留；`event_counted` 随事件保留期清理；回填用 `activity:{id}` 与 `source=backfill`，`issue_activities` 已删。`occurred_at` 是写入时刻而非事件时间，提交窗口取数据库时钟；消费者游标只比较 `id`，不参与 `occurred_at`（微秒经 JS 毫秒裁剪会无限重读）。详情时间线走 `ActionLog.listForIssue`：过滤 `event_counted`，按 `date_trunc('milliseconds', occurred_at)` 与 `id` 倒序分页，游标存毫秒与 action id；回填保留原 `occurred_at`，不能用 `id` 代替时间。规范 Schema 与枚举只在根入口。

评论归 Issue 活动/协作子系统，不建独立包/表/评论框；将来正文作为可变 Note 存储，事实只追加 `COMMENT`/`COMMENT_EDIT`/`COMMENT_DELETE` 与 `comment_id`，时间线统一解析，通知/收件箱/外部同步经 outbox；依赖具备前不做独立 CRUD。

合并只接受同项目 error Issue，主 Issue 按首次更早、次数更多、id 更小选出，对齐 Sentry `issues/merge.py`；事件、指纹、事实与 Release 关联移到主 Issue，写 `issue_merges` 快照与 `issue_redirects`（旧 id→主），删子 Issue；事实迁移更新 `issue_id` 列与载荷 `issueId`，是唯一更新已有事实的场景，对齐 Sentry `merge_objects`；主 Issue 计数与代表字段取合并结果；旧 id 读取经 redirect 链，上限 8 跳。取消合并按快照重建新 id，恢复合并前状态/优先级/负责人与 Release 归属（不反推合并期间新 Release），移回快照指纹与事件，旧 id 指向新 Issue；不迁回历史事实，只记 `issues_unmerged`；剩余 Issue 按事件重算。与 Sentry 不同：新 Issue 恢复子 Issue 合并前分诊状态，而非继承源 Issue。

归档条件记 Issue 行 `ignore_*`（`ignore_until`/`count`/`window`/`user_count`/`user_window` 与基线 `ignore_state`）；有窗口条件按 `events` 实时统计，无额外计数器；事件到达同事务判断，命中转 `unresolved`、清条件并写 `ingest` 的 `status_changed`；`ignore_until` 到期由 worker 扫描写 `system` 的 `status_changed`；手动转非 `ignored` 清条件，再归档覆盖旧条件；合并快照含 `ignore_*`，取消合并恢复；不支持 Until escalating。

Issue 搜索用 `@sentry/search-syntax` 解析器，校验对齐 Sentry 前端：否定 `!`，非法枚举/值/引号/日期/数值/`has` 与解析错误都出诊断并 400；支持 `AND`/`OR`、括号与 `!` 单项，`AND` 高于 `OR`；SQL 在 `issue/postgres/list/conditions.ts` 按树组合。字段分 Issue（`is`/`status`/`level`/`priority`/`assigned`/`times_seen`/`user_count`/`first_seen`/`age`/`last_seen`/`date`）、事件属性（`environment`/`release`/`has`）与标签；`times_seen` 为累计计数，`user_count` 实时 distinct `user_key`；相对日期以窗口结束时间为基准。标签在 ingest 时从小写键写 `events.tags`，内置键走事件列，其余查 `events.tags`；`has:` 只查事件属性/标签；控制台经 `listTagValues`/`listTagKeys` 给建议；存量未回填。

详情页事件搜索独立解析器与 AST：禁自由文本与 Issue 专有字段，只接受事件投影列、时间字段（`timestamp`/`time`/`date`）、`has` 与标签；`tags[key]` 强制原始标签，简单键优先内置字段；枚举只校验 `level` 与 `event.type`；控制台复用 `SearchBar` 与 `search-errors`。AST 由 eventstore 编译单行 SQL，`list` 与 `selectIssueEvent` 用同一条件，非法 400；前端查询变化清 `eventId` 并重置分页，诊断存在时不请求；只覆盖投影列与标签，不支持自由文本。
