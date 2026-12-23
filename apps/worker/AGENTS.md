# worker

- 未知错误折 `Defect` 不重试；重试次数耗尽走 `exhaust`，保留最后真实错误。
- `IngestQueue.complete`/`fail` 必须在 `Database.transaction` 内与业务写入同事务调用；`complete` 返回 `false`（租约失效）时必须回滚业务写入并返回 `lease_lost`。
- `pruner.ts` 清理必须使用同一 cutoff，删过期 Release 后必须同步调 `IssueStore.forgetReleases`（无跨包外键）。
- `issue_action_log` 消费者必须幂等，且依赖提交窗口假设 `MaxTxDuration < COMMIT_WINDOW_SECONDS`。
- 通知体入队时已渲染定型，投递与重试禁止重查库。
