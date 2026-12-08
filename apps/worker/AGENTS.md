# worker

`consumer.ts` 只管领取、并发、超时、失败归类、重试退避与生命周期；单个 delivery 的跨领域编排在 `event_manager.ts`。

重试策略留在 worker：`RETRYABLE` 是运行时策略，不是持久化词汇。未知 typed 错误与次数耗尽折叠为 `Defect`，属运维关注，不重试。

`IngestQueue.complete` / `fail` 通过 `Db` 取连接，必须在 `Database.transaction` 内调用才会与事件、Issue 写入同事务提交；在事务外调用会另开连接，失去原子性。

payload 解码在 inbox 适配器完成，consumer 只处理已解码事件，不对 `unknown` 再做一次解码。
