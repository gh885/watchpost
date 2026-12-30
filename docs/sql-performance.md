# 查询性能

在 `watchpost_verify` 上以 4 万事件、约 300 个 Issue 做过 `EXPLAIN (ANALYZE, BUFFERS)`。

## 索引取舍

- `events_project_issue_timestamp_idx`：Issue 列表窗口事件数走 Bitmap Index Scan，按 `received_at` 的索引对 `timestamp` 过滤无效。
- `events_project_environment_timestamp_idx` 与 `issue_occurrences_project_env_timestamp_idx`：`issueStats` 按 `issue_category` 拆分查询，避免错误 Issue 扫 `issue_occurrences` 或性能 Issue 扫 `events`。
- `issue_action_log_issue_activity_idx` 与 `issue_action_log_occurrence_occurred_at_idx`：将时间线/回归查询与高频 `event_counted` 清理隔离。
- `spans_transactions_desc_start_idx` 与 `spans_project_start_trace_idx`：覆盖事务摘要筛选与 Trace 列表两阶段聚合。
- 默认 `last_seen desc` 在单项目占比高时走顺序扫描合理；高选择度过滤走 `issues_project_status_last_seen_idx`。

## 统计查询验证

2026-12-30 在本地 PostgreSQL 18 的临时表上，以单 Issue 12 万事件、90 天均匀分布、30% 非空用户、14 天查询窗口做等价性与 `EXPLAIN (ANALYZE, BUFFERS)` 验证。历史用户与周期计数合并查询为 51–55 ms，拆分后两条查询合计 38–41 ms；不含网络往返，不代表生产容量，用户密度与窗口占比变化后须重新评估。

Tag 分页参考 Sentry `src/sentry/tagstore/snuba/backend.py` 的 `get_group_tag_keys_and_top_values` 与 `get_group_tag_value_iter`；沿用按 key 限量语义，以 PostgreSQL 窗口函数替代 Snuba `limitby`。分页减少返回行数，不免除源事件聚合扫描。

## 已知成本与未评估项

- `issueStats` 的历史去重用户数仍需扫描保留范围内的非空用户；不能把每日去重人数相加替代精确统计。
- 指标排序（events / users / trends）用相关子查询还是预聚合派生表：样本不足决策（早期基准 4.9 ms 对 3.9 ms）。调整排序或游标前须在可复现数据（`vp run demo`）上跑 `EXPLAIN (ANALYZE, BUFFERS)` 验证收益与等价性。
