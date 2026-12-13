# 查询性能

在 `watchpost_verify` 上用 4 万事件、约 300 个 Issue 做过 `EXPLAIN (ANALYZE, BUFFERS)`。

## 索引取舍

- `events_project_issue_timestamp_idx (project_id, issue_id, timestamp)`：Issue 列表的当前窗口事件数走 Bitmap Index Scan；原先按 `received_at` 的索引对 `timestamp` 过滤无效。
- `events_project_environment_timestamp_idx (project_id, environment, timestamp)`：趋势查询按环境 + 时间过滤时不再依赖 `received_at` 索引。
- 默认排序（`last_seen desc`）在单项目占比高时走顺序扫描是合理的；项目或状态过滤选择度高时用 `issues_project_status_last_seen_idx`。

## 已知成本

`issueStats` 的用户数与周期计数没有时间下界（用户数按 Issue 全量统计），事件量增长后成本线性上升；趋势查询按 `[start, end)` 分桶，索引可用。

## 未评估

指标排序（events / users / trends）用相关子查询还是预聚合派生表：本地样本量级不足以决策，更早的合成基准只有约 4.9 ms 对 3.9 ms。需要在 4 万事件、数百 Issue 的可复现数据上覆盖各排序、环境过滤与游标做 `EXPLAIN (ANALYZE, BUFFERS)`，确认收益与结果等价后再改。`listIssues` 的筛选组合很多，执行计划随数据分布变化，调整排序或游标时必须重新核对。

复现：本地导入数据（`vp run demo#demo` 或等价数据）后对 `list-issues` / `issueStats` 的 SQL 跑 `EXPLAIN (ANALYZE, BUFFERS) <query>;`。
