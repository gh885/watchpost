# worker

`consumer.ts` 只管领取、并发、超时、失败归类与事件处理编排；单次 delivery 的预算、退避、终态失败与租约结算由 `delivery_lifecycle.ts` 的纯 XState 状态机驱动，`consumer.ts` 与 `delivery_consumer.ts` 共用，跨领域事务留在 `event_manager.ts`。失败状态写入失败时保留租约供下一轮恢复，不回滚已完成业务写入；消费循环缺陷不停止后续轮询。

重试策略留在 worker：`RETRYABLE` 是运行时策略，不是持久化词汇；未知 typed 错误折成 `Defect` 不重试。次数耗尽走 `exhaust`，只把行改成 `failed`、保留最后一次真实失败，耗尽只进 outcome 与指标。

`IngestQueue.complete` / `fail` 通过 `Db` 取连接，必须在 `Database.transaction` 内调用才会与事件、Issue 写入同事务提交；事务外调用会另开连接。`complete` 返回 `false`（租约已过期或被抢占）时，`event_manager.ts` 回滚业务事务并返回 `lease_lost`，由 `consumer.ts` 交状态机按租约失效放弃。`event_manager.ts` 按 `event.type` 分流：`transaction` 只写 `spans`、正文与 Release，不调用 Issue 归组；重复事务返回 `duplicate` 且不覆盖已有 span；行文本失败归类按事件类型记 `error` / `transaction`。`pruner.ts` 在同一 cutoff 清理事件、正文、span 与事实。payload 解码在 inbox 适配器完成，consumer 只处理已解码事件。

`action_consumer.ts` 只读 `issue_action_log` 并推进游标，不做规则求值。`COMMIT_WINDOW_SECONDS` 基准取数据库时钟：日志在业务事务内提交，游标越过未提交行会永久漏读；消费必须幂等，崩溃重放只重复打日志，游标只有它写。`alert_consumer.ts` 用编号 `alerts` 的游标独立消费同一事实流；规则在 `@watchpost/alerts`，命中依赖唯一索引，重复求值不重复记账。

`delivery_consumer.ts` 只读 `notification_outbox`，不读事实流、不改规则。4xx（429 除外）终态，5xx、429 与传输失败按 `2^attempts` 退避，上限 `WORKER_DELIVERY_MAX_ATTEMPTS`。通知体写入 outbox 时已渲染，投递不重新查库，改格式只影响新命中。
