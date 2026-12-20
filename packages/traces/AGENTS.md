# traces

transaction 是 trace 的根 span，不是 Issue：不归组、不创建 Issue，只写 `spans` 与 `event_node` 正文；错误走 Issue 链路，经 `trace_id`/`span_id` 关联回 trace。投影沿用 Sentry `snuba/trace.py`：根 span `is_transaction` 为 true，子 span 通过 `parent_span_id` 组成森林（一条 trace 可有多个事务段）。

`spans` 按 `(project_id, trace_id, span_id)` 唯一，读取按 `project_id` 过滤，跨项目 trace 不支持；`transaction_event_id` 指向根事件。写入用 `onConflictDoNothing`，重复事务不覆盖已有行；去重仍由 `event_node` 与 `spans` 同事务提交保证。只存 trace 视图与性能聚合投影（`op`、`description`、起止时间、`status`、`tags`、`measurements`、`release`、`environment`、`user_key`），`measurements` 与 `user_key` 只写根 transaction 行（`user_key` 同 `events.user_key` 口径，存量行未回填），完整 span 载荷留在 `event_node`；`prune` 按 `received_at` 与事件正文同 cutoff，过期后 trace 里只剩错误。时间戳用 `timestamp with time zone`，读写经 `epochSeconds`/`epochOf`；`start_timestamp` 缺省取事件 `timestamp`，结束不早于开始。错误关联只接受小写 16 位十六进制 `span_id`，脏值按无关联处理，不丢弃错误。

性能聚合与列表语义对照 Sentry `search/events/constants.py`、`datasets/discover.py`、`eap/spans/formulas.py`、`api/endpoints/organization_traces.py`、`utils/dates.py` 与 `api/endpoints/timeseries.py`，落为强类型 Postgres 查询而不引入 SnQL/EAP 采样：

- 失败判定：`status IS NOT NULL AND status NOT IN ('ok', 'cancelled', 'unknown')`。
- `tpm` 仅计 `is_transaction = true`，表格与汇总除以查询窗口分钟数，时序每桶除以桶粒度分钟数。
- `apdex` 使用固定默认阈值 `300ms`（`T` / `4T`），项目/单接口自定义阈值表暂未引入；`user_misery` 沿用 Beta 先验平滑（`α = 5.8875`, `β = 111.8625`）。
- Web Vitals 覆盖 `lcp`/`fcp`/`cls`/`inp`/`ttfb` 的 `p75` 与 `good`/`meh`/`poor` 分布；时序桶用 `date_bin` 现算并标注 `incomplete`（含 90s 摄入延迟窗口）。
- Trace 列表走两阶段查询：先按 `trace_id` 聚合分页，再拉本页完整 span 计算 Root Span 三级降级命名（无父 transaction → `pageload`/`navigation` → 最早 span）与 40-slice 迷你时间条；不做 `skip-recent` 强制截断，严格遵守 `[start, end)` 半开区间；错误数由 API 层调 `EventStore.countByTraces` 批量合入。

规范 Schema 与枚举在根入口；`./service` 只给服务端，`./db` 与 `./db/schema` 只给装配层与测试。浏览器通过 `@watchpost/contract` 读取，不直接依赖本包。
