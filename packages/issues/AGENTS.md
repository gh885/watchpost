# issues

`group_hashes` 在调用方事务内锁定再定位/新建 Issue；`record` 与事件插入、任务确认同事务，重复回滚不重复计数；缺失位置与级别不覆盖已有值。

回归重开：resolved Issue 收到解决后事件时重开并写 `issue_regressed`（`actor_id` 空为自动回归），按事件时间与 5 秒宽限对齐 Sentry `_handle_regression`。「在下一个 Release 中解决」写 `group_resolutions`（`anchor_at` 为解决时刻），比对事件 Release 创建时间，与 5 秒宽限互不替代；转非 resolved 删行。

删除锁顺序同 ingest（`group_hashes` → `issues`），分批删 `events` 与 `issue_occurrences`，指纹外键级联、事实保留。列表游标、主键与次级排序必须同步修改。

`issue_action_log` 为事实流：除合并迁移外只追加不删，无外键；动作按 `(project_id, idempotency_key)` 唯一，永久保留（`event_counted` 随事件清理）；`occurred_at` 取写入时刻与数据库提交窗口，消费者游标只比 `id`，详情时间线按毫秒截断 `occurred_at` 与 `id` 倒序分页。评论归入此协作子系统，不建独立表或 CRUD。

合并仅允许同项目 `error` 类别 Issue（性能 Issue 不可合并），主 Issue 按更早首次、更多次数、更小 id 选出；写 `issue_merges` 快照与 `issue_redirects`（解析上限 8 跳），事实迁移是唯一更新已有事实的场景。取消合并按快照新建 id 并恢复子 Issue 合并前分诊状态（与 Sentry 继承源 Issue 不同）。

归档条件记 `issues.ignore_*` 与基线 `ignore_state`，窗口条件实时统计（error 查 `events`、performance 查 `issue_occurrences`），命中转 `unresolved`；到期由 worker 扫描；不支持 Until escalating。

性能 Issue 落 `issue_category = 'performance'` 与具体 `issue_type`，明细存 `issue_occurrences`（按 `(project_id, issue_id, event_id)` 唯一，与事件同保留期清理），窗口指标/趋势/用户数/环境与 Release 筛选与 `events` 互斥聚合。

搜索经 `@sentry/search-syntax` 解析，非法即出诊断并 400。Issue 搜索覆盖 Issue 字段（含 `issue.category`/`issue.type`）、事件属性与标签；详情事件搜索独立 AST，仅覆盖事件投影列、时间、`has` 与标签，禁止自由文本。规范 Schema 只在根入口。
