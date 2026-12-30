# 查询性能

在 `watchpost_verify` 上以 4 万事件、约 300 个 Issue 做过 `EXPLAIN (ANALYZE, BUFFERS)`。

## 持续诊断口径

诊断将当前库的查询、表与会话统计和集群级 I/O/WAL 分开，不能把集群 WAL 归因给单个项目。累计计数用十进制字符串保留精度，SQL `NULL` 保留缺失语义；死元组与存活元组只是估计值。

查询按累计耗时或资源计数排序，不用单次慢查询代替总成本；比较两个快照时先核对 reset 时间、每条查询的 `statsSince` 与淘汰计数。`pg_stat_statements` 不保证与原生统计视图同一原子快照，计数也有刷新延迟。诊断本身会出现在统计中，不重置共享统计来消除观测成本。

默认保持 planning 与 I/O timing 关闭，避免未测量的额外计时开销；常量归一化不是脱敏保证，默认不读取代表 SQL，关闭 utility 跟踪以减少 DDL 中字面量进入统计。依据 PostgreSQL 18 官方 `pgstatstatements` 与 `monitoring-stats` 文档，不引入远程数据库采集器。

## 索引取舍

- `events_project_issue_timestamp_idx`：Issue 列表窗口事件数走 Bitmap Index Scan，按 `received_at` 的索引对 `timestamp` 过滤无效。
- `events_project_environment_timestamp_idx` 与 `issue_occurrences_project_env_timestamp_idx`：`issueStats` 按 `issue_category` 拆分查询，避免错误 Issue 扫 `issue_occurrences` 或性能 Issue 扫 `events`。
- `issue_action_log_issue_activity_idx` 与 `issue_action_log_occurrence_occurred_at_idx`：将时间线/回归查询与高频 `event_counted` 清理隔离。
- `spans_transactions_desc_start_idx` 与 `spans_project_start_trace_idx`：覆盖事务摘要筛选与 Trace 列表两阶段聚合。
- 默认 `last_seen desc` 在单项目占比高时走顺序扫描合理；高选择度过滤走 `issues_project_status_last_seen_idx`。

## 文本搜索索引验证

2026-12-30 在 PostgreSQL 18 临时表上，以 12 万条 Issue、10 个项目、100 条稀疏命中、`last_seen/id` 排序和 26 条返回页验证。原 `strpos` 查询为 3.1–4.2 ms，trigram GIN 查询为 0.20–0.23 ms，执行计划从项目时间索引过滤改为 Bitmap Index Scan；仅说明该合成场景，不代表所有搜索都提速。

保留标题、id 与 location 的字面量子串语义，不改为分词或相似度搜索；表达式索引和查询共用一个 SQL 定义。验证覆盖大小写、中文、百分号、下划线和反斜杠。依据 PostgreSQL 18 `pg_trgm` 文档；没有可提取 trigram 的短词与符号搜索仍可能全扫描，GIN 会增加文本写入成本，因此不向所有 Tag 与反馈字段铺索引。

## 统计查询验证

2026-12-30 在本地 PostgreSQL 18 的临时表上，以单 Issue 12 万事件、90 天均匀分布、30% 非空用户、14 天查询窗口做等价性与 `EXPLAIN (ANALYZE, BUFFERS)` 验证。历史用户与周期计数合并查询为 51–55 ms，拆分后两条查询合计 38–41 ms；不含网络往返，不代表生产容量，用户密度与窗口占比变化后须重新评估。

Tag 分页参考 Sentry `src/sentry/tagstore/snuba/backend.py` 的 `get_group_tag_keys_and_top_values` 与 `get_group_tag_value_iter`；沿用按 key 限量语义，以 PostgreSQL 窗口函数替代 Snuba `limitby`。分页减少返回行数，不免除源事件聚合扫描。

## 有序内部主键验证

2026-12-30 在隔离库的持久表上，以 20 万行、UUID 主键、项目时间索引与约 200 字节载荷交替验证 UUIDv4/v7。v7 主键索引为 6.33 MB，v4 为 8.59–8.87 MB，减少约 26%–29%；写入耗时受缓存和检查点影响，两种方案都有离群值，不作普遍提速承诺。

事件索引与入站队列的内部主键统一使用 PostgreSQL 18 原生 UUIDv7；存量非 v7 ID 用原生时间偏移参数按 `received_at` 重写，不保留旧 ID 映射。客户端事件 ID、业务关联、载荷、状态与租约随机 token 不变；有效租约存在时迁移拒绝执行。旧的事件分页游标与任务 ID 作废，重新获取，不提供兼容解析。UUID 时间信息不代替业务时间与提交顺序，跨连接也不保证严格单调；查询仍以显式时间与次级 ID 排序。

## 已知成本与未评估项

- `issueStats` 的历史去重用户数仍需扫描保留范围内的非空用户；不能把每日去重人数相加替代精确统计。
- 指标排序（events / users / trends）用相关子查询还是预聚合派生表：样本不足决策（早期基准 4.9 ms 对 3.9 ms）。调整排序或游标前须在可复现数据（`vp run demo`）上跑 `EXPLAIN (ANALYZE, BUFFERS)` 验证收益与等价性。
