# traces

- 性能问题检测对照 Sentry `issue_detection/detectors/`，Trace 列表与聚合对照 Sentry `organization_traces.py` / `organization_trace.py`；以强类型 Postgres 实时查询替代 SnQL/EAP 采样。
- 时间范围严格遵守 `[start, end)`，不做 Sentry 的 `skip-recent` 截断。
- `spans` 与 `event_node` 必须同事务去重且同 cutoff 清理（过期后 trace 仅剩错误）。
