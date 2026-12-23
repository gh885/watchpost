# issues

- `record` 须在调用方事务内锁 `group_hashes` 并与事件/任务确认同事务；删除锁顺序必须与 ingest 一致（`group_hashes` → `issues`）防死锁。
- 回归判定对照 Sentry `_handle_regression`（5 秒宽限）；「在下一个 Release 解决」的 `group_resolutions` 比对 Release 创建时间而非 semver，与 5 秒宽限互不替代。
- `issue_action_log` 无外键，除合并迁移外只追加不删；消费者游标只比 `id`，时间线按毫秒截断 `occurred_at` 与 `id` 分页；评论归入此表，不建独立表。
- 取消合并按快照新建 id 并恢复子 Issue 合并前分诊状态（刻意与 Sentry 继承源 Issue 不同）。
- 列表游标、主键与次级排序必须同步修改，防止分页漏行或重复。
