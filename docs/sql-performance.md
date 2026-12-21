# 查询性能

在 `watchpost_verify` 上用 4 万事件、约 300 个 Issue 做过 `EXPLAIN (ANALYZE, BUFFERS)`。

## 索引取舍

- `events_project_issue_timestamp_idx (project_id, issue_id, timestamp)`：Issue 列表当前窗口事件数走 Bitmap Index Scan，按 `received_at` 的索引对 `timestamp` 过滤无效。
- `events_project_environment_timestamp_idx (project_id, environment, timestamp)` 与 `issue_occurrences_project_env_timestamp_idx`：趋势查询按环境 + 时间过滤；`issueStats` 按 `issue_category` 拆分查询，避免错误 Issue 扫 `issue_occurrences` 或性能 Issue 扫 `events`。
- `issue_action_log_issue_activity_idx`（`WHERE type <> 'event_counted'`）与 `issue_action_log_occurrence_occurred_at_idx`（`WHERE type = 'event_counted'`）：将时间线/回归状态查询与高频 `event_counted` 清理路径隔离。
- `spans_transactions_desc_start_idx`（`WHERE is_transaction`）与 `spans_project_start_trace_idx`：覆盖 `/transactions/summary` 按事务名筛选及 Trace 列表第一阶段 `trace_id` 聚合。
- 默认 `last_seen desc` 在单项目占比高时走顺序扫描合理；项目或状态过滤选择度高时用 `issues_project_status_last_seen_idx`。

## 已知成本

`issueStats` 的用户数与周期计数没有时间下界，事件量增长后成本线性上升；趋势查询按 `[start, end)` 分桶，索引可用。

## 未评估

指标排序（events / users / trends）用相关子查询还是预聚合派生表：本地样本不足决策（早期基准约 4.9 ms 对 3.9 ms）。需在可复现数据上覆盖各排序、环境过滤与游标，用 `EXPLAIN (ANALYZE, BUFFERS)` 确认收益与结果等价后再改；调整排序或游标时重新核对执行计划。

复现：本地导入数据（`vp run demo#demo` 或等价数据）后对 `list-issues` / `issueStats` 的 SQL 执行 `EXPLAIN (ANALYZE, BUFFERS) <query>;`。
