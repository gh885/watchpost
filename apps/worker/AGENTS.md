# worker

- 未知错误折 `Defect` 不重试；重试次数耗尽走 `exhaust`，保留最后真实错误。
- `IngestQueue.complete` / `IngestItemQueue.complete` 返回 `false` 时必须回滚业务写入并返回 `lease_lost`（队列语义见 `@watchpost/inbox`）。
- `pruner.ts` 清理必须使用同一 cutoff。
- `issue_action_log` 消费者必须幂等；新增消费者须同步接入清理水位与 `specs/ActionLogCursor.tla`。
- 通知体入队时已渲染定型，投递与重试禁止重查库。
