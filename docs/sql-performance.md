# 查询性能

在 `watchpost_verify` 上用 4 万事件、约 300 个 Issue 做 `EXPLAIN (ANALYZE, BUFFERS)`。结论与后续动作：

## 已确认

- 新增 `events_project_issue_timestamp_idx (project_id, issue_id, timestamp)` 后，Issue 列表的当前窗口事件数走 Bitmap Index Scan；原先按 `received_at` 的索引无法用于 `timestamp` 过滤。
- 新增 `events_project_environment_timestamp_idx (project_id, environment, timestamp)`，趋势查询按环境 + 时间过滤时不再依赖 `received_at` 索引。
- 默认排序（`last_seen desc`）在单项目占比高时走顺序扫描是合理选择；项目/状态过滤选择度高时使用 `issues_project_status_last_seen_idx`。
- `issueStats` 的用户数与周期计数没有时间下界（用户数按 Issue 全量统计），事件量增长后成本线性上升；趋势查询按 `[start, end)` 分桶，索引可用。

## 已识别但未改

- `listIssues` 的筛选条件组合很多，执行计划随数据分布变化；调整排序或游标时必须重新核对 `EXPLAIN`。

## 指标排序改写评估

本地库迁移后只有 31 个 Issue、174 个事件，不足以评估真实规模。以项目 `1003`（10 个 Issue、62 个事件）执行等价事件数排序 SQL：相关子查询为 0.147 ms、32 个 buffer hits；预聚合派生表为 0.142 ms、9 个 buffer hits。该样本太小，耗时差异没有决策意义；而更早的隔离合成基准（300 Issue、4 万事件）仅显示约 4.9 ms 对 3.9 ms。当前不改生产排序实现，也不维护重复计数。需要在约 4 万事件、数百 Issue 的可复现项目数据上，对实际查询覆盖 events、users、trends 排序、环境过滤和游标做 `EXPLAIN (ANALYZE, BUFFERS)`，确认收益和排序结果等价后再决定。

## 复现方式

在本地库导入数据后（`vp run demo#demo` 或等价数据），对 `list-issues` / `issueStats` 的 SQL 运行 `EXPLAIN (ANALYZE, BUFFERS) <query>;`。指标排序需要至少 4 万事件、数百 Issue 的可复现项目数据才具备决策意义。
