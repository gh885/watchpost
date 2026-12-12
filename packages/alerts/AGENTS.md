# alerts

条件是封闭联合：`new_issue`、`regression`、`event_frequency`。已有条件的含义不改，只能新增成员；规则行长期保留，旧载荷必须继续能解析。

阈值语义与 [Sentry `EventFrequencyCountHandler`](https://github.com/getsentry/sentry/blob/master/src/sentry/workflow_engine/handlers/condition/event_frequency_handlers.py) 一致：窗口内次数**大于**阈值才触发，不是大于等于。窗口是从日志查的滑动窗口，不用累计计数器，避免两种口径对不上。

`alert_hits` 只追加，`(rule_id, event_id)` 唯一：一个事实对一条规则只算一次命中，并发消费者重复求值也不会重复记账。`alert_rule_states` 只为节流保存最后命中时间，不作为统计来源。

规则只对 `created_at` 之后的事实求值，启用前的历史不补发。求值在 worker 的 `alert_consumer.ts` 里，不在事件事务里；命中只落库，外部投递未实现。
