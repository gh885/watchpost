# 查询性能

在 `watchpost_verify` 上以 4 万事件、约 300 个 Issue 做过 `EXPLAIN (ANALYZE, BUFFERS)`。

## 索引取舍

- `events_project_issue_timestamp_idx`：Issue 列表窗口事件数走 Bitmap Index Scan，按 `received_at` 的索引对 `timestamp` 过滤无效。
- `events_project_environment_timestamp_idx` 与 `issue_occurrences_project_env_timestamp_idx`：`issueStats` 按 `issue_category` 拆分查询，避免错误 Issue 扫 `issue_occurrences` 或性能 Issue 扫 `events`。
- `issue_action_log_issue_activity_idx` 与 `issue_action_log_occurrence_occurred_at_idx`：将时间线/回归查询与高频 `event_counted` 清理隔离。
- `spans_transactions_desc_start_idx` 与 `spans_project_start_trace_idx`：覆盖事务摘要筛选与 Trace 列表两阶段聚合。
- 默认 `last_seen desc` 在单项目占比高时走顺序扫描合理；高选择度过滤走 `issues_project_status_last_seen_idx`。

## 已知成本与未评估项

- `issueStats` 的用户数与周期计数无时间下界，事件量增长后线性上升。
- 指标排序（events / users / trends）用相关子查询还是预聚合派生表：样本不足决策（早期基准 4.9 ms 对 3.9 ms）。调整排序或游标前须在可复现数据（`vp run demo#demo`）上跑 `EXPLAIN (ANALYZE, BUFFERS)` 验证收益与等价性。
