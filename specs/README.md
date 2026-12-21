# 并发协议规约

使用原生 TLA+ 规约（`.tla` + `.cfg`），由 `tla-ts` 执行穷举模型检验，只覆盖并发交错与时序不变量，不覆盖常规 CRUD。

## 运行

```bash
vp run spec:check
```

## 规约清单

| 规约                  | 对应实现                                                                                                                                                                                                                                                          | 验证性质                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `LeaseQueue.tla`      | `packages/postgres/src/lease-queue.ts`、`packages/inbox/src/queue/postgres.ts`、`packages/alerts/src/outbox/postgres.ts`、`apps/worker/src/delivery_lifecycle.ts`、`apps/worker/src/consumer.ts`、`apps/worker/src/event_manager.ts`、`apps/worker/src/pruner.ts` | 租约字段一致性、单一有效持有者、不超预算执行、旧租约不覆写、保留期内事件至多计数一次、崩溃/抢占/人工重试下最终收敛                    |
| `ActionLogCursor.tla` | `packages/issues/src/action-log/postgres.ts`、`apps/worker/src/polling.ts`、`apps/worker/src/action_consumer.ts`、`apps/worker/src/alert_consumer.ts`、`packages/alerts/src/rule/postgres.ts`                                                                     | `MaxTxDuration < CommitWindow` 下不漏读、回滚事务不可见、不补发历史规则告警、崩溃重放不重复投递、动作事实不被清理、游标单调且最终消费 |

## 已知建模边界

- `LeaseQueue.tla` 忠实建模了 `EventManager.save` 中 `completeLease` 返回 `false` 后仍提交业务事务的现状；因此「事件已落库」并不蕴含 `ingest_inbox` 最终必为 `completed`（租约过期后业务提交、随后重领失败或超预算可使队列行停在 `failed`，但保留期内事件计数仍满足至多一次）。
- `ActionLogCursor.tla` 依赖协议前置假设 `MaxTxDuration < CommitWindow`；单次写入事务耗时超过 `COMMIT_WINDOW_SECONDS` 时，游标推进会跳过后提交的小 `id` 事实。
