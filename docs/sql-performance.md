# 查询性能

在 `watchpost_verify` 上以 4 万事件、约 300 个 Issue 做过 `EXPLAIN (ANALYZE, BUFFERS)` 基线。

## 持续诊断口径

诊断将当前库的查询、表与会话统计和集群级 I/O/WAL 分开，不能把集群 WAL 归因给单个项目。累计计数用十进制字符串保留精度，SQL `NULL` 保留缺失语义；死元组与存活元组只是估计值。

查询按累计耗时或资源计数排序，不用单次慢查询代替总成本；比较快照先核对 reset 时间、每条查询的 `statsSince` 与淘汰计数。`pg_stat_statements` 与原生统计视图不保证同一原子快照，计数有刷新延迟；诊断本身会出现在统计中，不重置共享统计来消除观测成本。

默认关闭 planning 与 I/O timing，避免未测量的额外计时开销；常量归一化不是脱敏保证，默认不读取代表 SQL，关闭 utility 跟踪以减少 DDL 字面量进入统计。依据 PostgreSQL 18 `pgstatstatements` 与 `monitoring-stats` 文档，不引入远程数据库采集器。

## 索引取舍

- `events_project_issue_timestamp_idx`：Issue 列表窗口事件数走 Bitmap Index Scan；按 `received_at` 的索引对 `timestamp` 过滤无效。
- `events_project_environment_timestamp_idx` 与 `issue_occurrences_project_env_timestamp_idx`：`issueStats` 按 `issue_category` 拆分查询，避免错误 Issue 扫 `issue_occurrences` 或性能 Issue 扫 `events`。
- `issue_action_log_issue_activity_idx` 与 `issue_action_log_occurrence_occurred_at_idx`：将时间线/回归查询与高频 `event_counted` 清理隔离。
- `spans_transactions_desc_start_idx` 与 `spans_project_start_trace_idx`：覆盖事务摘要筛选与 Trace 列表两阶段聚合。
- 默认 `last_seen desc` 在单项目占比高时走顺序扫描合理；高选择度过滤走 `issues_project_status_last_seen_idx`。

## 验证结论

- **文本搜索**（2026-12-30，PostgreSQL 18 临时表，12 万 Issue、10 项目、100 条稀疏命中）：原 `strpos` 3.1–4.2 ms，trigram GIN 0.20–0.23 ms；保留标题、id 与 location 的字面量子串语义，表达式索引与查询共用一个 SQL 定义，覆盖大小写、中文、百分号、下划线与反斜杠。短词与符号仍可能全扫描，GIN 增加写入成本，不向所有 Tag 与反馈字段铺索引。依据 PostgreSQL 18 `pg_trgm` 文档。
- **统计查询**（同日，单 Issue 12 万事件、90 天均匀分布、30% 非空用户、14 天窗口）：历史用户数与周期计数合并查询 51–55 ms，拆分后合计 38–41 ms（不含网络往返，用户密度或窗口占比变化后须重验）。Tag 分页参考 Sentry `src/sentry/tagstore/snuba/backend.py` 的 `get_group_tag_keys_and_top_values` 与 `get_group_tag_value_iter`，沿用按 key 限量语义，以 PostgreSQL 窗口函数替代 Snuba `limitby`；分页减少返回行数，不免除源事件聚合扫描。
- **有序内部主键**（同日，20 万行、UUID、项目时间索引与约 200 字节载荷交替）：v7 主键索引 6.33 MB，v4 为 8.59–8.87 MB，减少约 26%–29%；写入耗时受缓存与检查点影响，不作普遍提速承诺。事件索引与入站队列内部主键统一用 PostgreSQL 18 原生 UUIDv7；存量非 v7 ID 按 `received_at` 用原生时间偏移参数重写，不保留旧 ID 映射。客户端事件 ID、业务关联、载荷、状态与租约随机 token 不变；有效租约存在时迁移拒绝执行。旧分页游标与任务 ID 作废需重新获取；UUID 时间信息不代替业务时间与提交顺序，查询仍以显式时间与次级 ID 排序。

## 已知成本与未评估项

- `issueStats` 的历史去重用户数仍需扫描保留范围内的非空用户，不能用每日去重人数相加替代精确统计。
- 指标排序（events / users / trends）用相关子查询还是预聚合派生表尚无足够样本（早期基准 4.9 ms 对 3.9 ms）；调整排序或游标前须在可复现数据（`vp run demo`）上跑 `EXPLAIN (ANALYZE, BUFFERS)` 验证收益与等价性。
