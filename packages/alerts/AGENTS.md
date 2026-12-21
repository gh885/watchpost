# alerts

条件是封闭联合：`new_issue`、`regression`、`event_frequency`。已有条件含义不可改，只能新增成员；旧载荷必须继续可解析。阈值语义同 [Sentry `EventFrequencyCountHandler`](https://github.com/getsentry/sentry/blob/master/src/sentry/workflow_engine/handlers/condition/event_frequency_handlers.py)：窗口内次数**大于**阈值才触发，窗口从日志滑动查询，不用累计计数。

`alert_hits` 只追加，`(rule_id, issue_id, event_id)` 唯一；`alert_rule_states` 只存节流最后命中时间，不作统计来源。规则只对 `created_at` 之后的事实求值，启用前历史不补发。消费者读 `rules()` 只看启用规则，控制台账单读 `allRules()`；编辑整条替换不 patch。

命中与投递同事务：`record` 写 `alert_hits` 再按 `actions` 写 `notification_outbox`，外部请求不在这里发。通知体入队时定型（`NOTIFICATION_PAYLOAD_VERSION`），重试不重新渲染，改形状要加版本；`(hit_id, action_index)` 唯一。退避、重试上限与终态判定留 worker，这里只提供 claim/complete/fail/exhaust；`exhaust` 只把行改成 `failed` 并释放租约，保留最后错误。手动重试只认 `failed`，重置 `attempts` 重新排队；`pending`/`processing` 不重排。
