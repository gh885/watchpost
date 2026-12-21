# traces

transaction 落 `spans` 与 `event_node` 正文，不直接归组为错误 Issue；worker 同事务运行 8 类纯函数性能问题检测（对照 Sentry `issue_detection/detectors/` 默认阈值，从 `raw.spans` 补算 SQL/URL 参数化 hash 与 `span.data`），命中结果以 `performance` 类别写 `issues` 与 `issue_occurrences`。错误经小写 16 位十六进制 `span_id` 关联回 trace（脏值忽略，不丢弃错误）。

`spans` 按 `(project_id, trace_id, span_id)` 唯一，不支持跨项目 trace；写入 `onConflictDoNothing` 不覆盖已有行，去重由与 `event_node` 同事务保证。`measurements` 与 `user_key` 只写根 transaction 行（存量未回填），完整载荷留在 `event_node`；`prune` 与正文同 cutoff，过期后 trace 仅剩错误。`start_timestamp` 缺省取 `timestamp`，结束不早于开始。

性能聚合与列表对照 Sentry 语义以强类型 Postgres 实时查询实现，不引入 SnQL/EAP 采样：

- 失败判定：`status IS NOT NULL AND status NOT IN ('ok', 'cancelled', 'unknown')`；`tpm` 仅计 `is_transaction = true`；`apdex` 固定 `300ms`；`user_misery` 用 Beta 平滑（`α = 5.8875`, `β = 111.8625`）。
- 时序桶用 `date_bin` 现算并标 `incomplete`（含 90s 摄入延迟）；Trace 列表两阶段查询（先分页 `trace_id` 再拉全 span 算三级降级 Root Span 与 40-slice Breakdown），严格遵守 `[start, end)` 不做 `skip-recent` 截断；错误数由 API 调 `EventStore.countByTraces` 合入。

规范 Schema 与枚举在根入口；浏览器经 `@watchpost/contract` 读取，不直引本包。
