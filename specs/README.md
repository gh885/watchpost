# 并发协议规约

原生 TLA+ 规约（`.tla` + `.cfg`），仅覆盖并发交错与时序不变量，不覆盖常规 CRUD。

## 建模前置假设

- `LeaseQueue.tla`：`EventManager.save` 必须在同事务 `completeLease` 返回 `false` 时回滚业务写入，防止已落库事件使 `ingest_inbox` 停在 `failed` 或业务计数超出成功确认次数。
- `ActionLogCursor.tla`：依赖 `MaxTxDuration < CommitWindow`；单次写入事务耗时超过 `COMMIT_WINDOW_SECONDS` 时，游标推进会跳过后提交的小 `id` 事实。
