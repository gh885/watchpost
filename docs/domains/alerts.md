# 告警与通知

覆盖告警规则求值（`@watchpost/alerts`）、同事务 Outbox 与通知投递保留。入站与投递队列共用的领取、租约与坏行隔离规则见 [ingest.md](ingest.md)。

## 规则求值

- 条件与动作联合只增不改，旧载荷必须可解析；通知体入队时按 `NOTIFICATION_PAYLOAD_VERSION` 定型，破坏性形状变更须升版本。
- 频率阈值对照 Sentry `EventFrequencyCountHandler`（`src/sentry/workflow_engine/handlers/condition/event_frequency_handlers.py`）：窗口内次数严格大于阈值才触发，用日志滑动查询而非累计计数。
- 环境过滤对照 Sentry `Rule.environment_id`（`src/sentry/models/rule.py`）：无独立 `Environment` 表，直接匹配规范化环境字符串。
- `alert_rule_states` 仅存节流状态，不作统计来源；规则只对 `created_at` 之后的事实求值，不补发历史。

## Outbox 与投递

- 外部通知一律经同事务 Outbox 发布，禁止在业务事务内发起外部 HTTP/SMTP。
- 通知体入队时已渲染定型，投递与重试禁止重查库。
- 外部投递仍是至少一次语义，不能从超时判断对端是否已处理。对照 Sentry `src/sentry/sentry_apps/services/legacy_webhook/service.py` 的异步投递与 `src/sentry/uptime/consumers/results_consumer.py` 的响应处理，本地用 Effect HTTP 请求作用域管理连接和重定向，不等未使用的响应正文；仅配置正文断言时限量读取。

## 投递保留与重放

Sentry `src/sentry/hybridcloud/models/outbox.py` 在处理后删除消息；这里保留投递历史和失败重放窗口。积压和重试时间不能抵扣终态保留期。成功通知按 `delivered_at` 清理；失败任务（含重试耗尽）的 `available_at` 记最终失败时间，耗尽不覆盖最后一次实际错误。重放后再次结算重新起算。
