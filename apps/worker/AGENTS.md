# worker

`consumer.ts` 只管领取、并发、超时、失败归类、重试退避与生命周期；单个 delivery 的跨领域编排在 `event_manager.ts`。

重试策略留在 worker：`RETRYABLE` 是运行时策略，不是持久化词汇。未知 typed 错误与次数耗尽折叠为 `Defect`，属运维关注，不重试。

`IngestQueue.complete` / `fail` 通过 `Db` 取连接，必须在 `Database.transaction` 内调用才会与事件、Issue 写入同事务提交；在事务外调用会另开连接，失去原子性。

payload 解码在 inbox 适配器完成，consumer 只处理已解码事件，不对 `unknown` 再做一次解码。

`action_consumer.ts` 只读 `issue_action_log` 并推进游标，不做规则求值。`COMMIT_WINDOW_SECONDS` 是消费者能读到的最新边界：日志在业务事务内提交，游标越过未提交行的位置会永久漏读，所以只读取早于该窗口的事实。

消费本身必须幂等：崩溃在“读完”与“推进游标”之间会重放同一批，重放只重复打日志，不产生副作用。游标只有这一个消费者写，不做并发保护。

`alert_consumer.ts` 用编号 `alerts` 的游标独立消费同一份事实流，与 `action_consumer.ts` 互不相干。规则由 `@watchpost/alerts` 负责，worker 只做编排：查规则、查窗口次数、按规则求值、事务内写命中。

命中写入依赖 `(rule_id, event_id)` 唯一，重复求值不会重复记账；游标仍不做并发保护，多个 worker 同时跑只会多算命中，不会写错账。

`delivery_consumer.ts` 只读 `notification_outbox`，不读事实流、不改规则。4xx（429 除外）是终态，5xx、429 与传输失败按 `2^attempts` 退避重试，次数上限来自 `WORKER_DELIVERY_MAX_ATTEMPTS`；退避与终态判定留在 worker，是运行时策略，不是持久化词汇。

通知体在写入 outbox 时就已渲染，投递不重新查库；因此改通知格式只影响新命中，历史投递保持写入时的样子。
