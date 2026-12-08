# 查询性能

在 `watchpost_verify` 上用 4 万事件、约 300 个 Issue 做 `EXPLAIN (ANALYZE, BUFFERS)`。结论与后续动作：

## 已确认

- 新增 `events_project_issue_timestamp_idx (project_id, issue_id, timestamp)` 后，Issue 列表的当前窗口事件数走 Bitmap Index Scan；原先按 `received_at` 的索引无法用于 `timestamp` 过滤。
- 新增 `events_project_environment_timestamp_idx (project_id, environment, timestamp)`，趋势查询按环境 + 时间过滤时不再依赖 `received_at` 索引。
- 默认排序（`last_seen desc`）在单项目占比高时走顺序扫描是合理选择；项目/状态过滤选择度高时使用 `issues_project_status_last_seen_idx`。
- `issueStats` 的用户数与周期计数没有时间下界（用户数按 Issue 全量统计），事件量增长后成本线性上升；趋势查询按 `[start, end)` 分桶，索引可用。

## 已识别但未改

- 按指标排序（`events`/`users`/`trends`）时，窗口计数是相关子查询，在 `LIMIT` 之前对每个候选 Issue 各执行一次；229 个 Issue 时约 8–200ms，随项目 Issue 总量线性增长。需要改为一次分组聚合/CTE 或维护计数列，属于行为等价改写，先用真实数据验证再动。
- `listIssues` 的筛选条件组合很多，执行计划随数据分布变化；调整排序或游标时必须重新核对 `EXPLAIN`。

## 复现方式

本地库执行 `vp run db:migrate`，用 `vp run demo#demo` 或等价数据导入后，对 `list-issues` / `issueStats` 的 SQL 运行：

```sql
EXPLAIN (ANALYZE, BUFFERS) <query>;
```
