# alerts

条件是封闭联合：`new_issue`、`regression`、`event_frequency`。已有条件的含义不改，只能新增成员；规则行长期保留，旧载荷必须继续能解析。

阈值语义与 [Sentry `EventFrequencyCountHandler`](https://github.com/getsentry/sentry/blob/master/src/sentry/workflow_engine/handlers/condition/event_frequency_handlers.py) 一致：窗口内次数**大于**阈值才触发。窗口是从日志查的滑动窗口，不用累计计数器。

`alert_hits` 只追加，`(rule_id, event_id)` 唯一；`alert_rule_states` 只为节流保存最后命中时间，不作为统计来源。规则只对 `created_at` 之后的事实求值，启用前的历史不补发。

消费者读 `rules()` 只看启用中的规则，控制台账单读 `allRules()`：求值不该因为一次编辑看到停用的规则。编辑整条替换、不做局部 patch，避免「只改阈值」这种半更新语义。

命中与投递同事务：`record` 写 `alert_hits` 再按 `actions` 逐条写 `notification_outbox`，外部请求一律不在这里发。通知体在入队时定型（`NOTIFICATION_PAYLOAD_VERSION`），重试不重新渲染；改载荷形状要加版本而不是改旧字段。`(hit_id, action_index)` 唯一，重复求值不会重复入队。

退避、重试上限与终态判定属于投递策略，留在 worker；这里只提供 claim/complete/fail/exhaust。`exhaust` 只把行改成 `failed` 并释放租约，保留最后一次真实错误。

手动重试只认 `failed`，把 `attempts` 归零后重新排队：人做决定就该重新给一份完整预算。`pending` / `processing` 不重排，避免和正在跑的租约抢同一行。
