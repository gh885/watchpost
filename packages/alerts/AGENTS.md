# alerts

- 条件与动作联合只增不改，旧载荷必须保持可解析；通知体入队时按 `NOTIFICATION_PAYLOAD_VERSION` 定型，破坏性形状变更须升版本。
- 频率阈值对照 Sentry `EventFrequencyCountHandler`（`src/sentry/workflow_engine/handlers/condition/event_frequency_handlers.py`）：窗口内次数**严格大于**阈值才触发，从日志滑动查询不用累计计数。
- 环境过滤对照 Sentry `Rule.environment_id`（`src/sentry/models/rule.py`）：无独立 `Environment` 表，直接按规范化环境字符串匹配。
- `alert_rule_states` 仅存节流状态，不作统计来源；规则只对 `created_at` 之后的事实求值，不补发历史；`record` 与 `notification_outbox` 写入必须同事务，不在本包发外部请求。
