# 并发协议规约

原生 TLA+ 规约（`.tla` + `.cfg`），仅覆盖并发交错与时序不变量，不覆盖常规 CRUD。

## 建模前置假设

- `LeaseQueue.tla`：`EventManager.save` 必须在同事务 `deleteLease` 返回 `false` 时回滚业务写入，防止已落库事件使入站队列表停在 `failed` 或业务计数超出成功确认次数。
- `ActionLogCursor.tla`：按取号顺序建模，事务可乱序提交或回滚。读取只能跨过已结束的事务；清理必须等所有消费者推进。数据库如何判定空洞见[活动流消费取舍](../docs/domains/issues.md#活动流消费取舍)。
