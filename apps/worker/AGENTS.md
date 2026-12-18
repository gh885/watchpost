# worker

`consumer.ts` 只管领取、并发、超时、失败归类与事件处理编排；单次 delivery 的预算判定、退避重试、终态失败与租约结算由 `delivery_lifecycle.ts` 的纯 XState 状态机统一驱动，`consumer.ts` 与 `delivery_consumer.ts` 共用，跨领域业务事务留在 `event_manager.ts`。

失败状态写入失败时保留租约供下一轮恢复，不回滚已完成的业务写入；消费循环自身的缺陷不停止后续轮询。这是可用性底线，改重试逻辑时不要把失败改成「直接丢弃」。

重试策略留在 worker：`RETRYABLE` 是运行时策略，不是持久化词汇；未知 typed 错误折成 `Defect` 不重试。次数耗尽走队列的 `exhaust`，只把行改成 `failed`、保留最后一次真实失败，耗尽本身只进 outcome 与指标，不当作失败种类。

`IngestQueue.complete` / `fail` 通过 `Db` 取连接，必须在 `Database.transaction` 内调用才会与事件、Issue 写入同事务提交；在事务外调用会另开连接，失去原子性。

payload 解码在 inbox 适配器完成，consumer 只处理已解码事件，不对 `unknown` 再做一次解码。

`action_consumer.ts` 只读 `issue_action_log` 并推进游标，不做规则求值。`COMMIT_WINDOW_SECONDS` 是消费者能读到的最新边界，基准取数据库时钟：日志在业务事务内提交，游标越过未提交行的位置会永久漏读。消费本身必须幂等：崩溃在「读完」与「推进游标」之间会重放同一批，重放只重复打日志。游标只有这一个消费者写。

`alert_consumer.ts` 用编号 `alerts` 的游标独立消费同一份事实流，与 `action_consumer.ts` 互不相干。规则由 `@watchpost/alerts` 负责，worker 只做编排；命中写入依赖唯一索引，重复求值不会重复记账。

`delivery_consumer.ts` 只读 `notification_outbox`，不读事实流、不改规则。4xx（429 除外）是终态，5xx、429 与传输失败按 `2^attempts` 退避重试，上限来自 `WORKER_DELIVERY_MAX_ATTEMPTS`。通知体在写入 outbox 时已渲染，投递不重新查库，所以改通知格式只影响新命中。
