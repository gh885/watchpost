# packages/issues

Issue 的存储与生命周期规则。指纹怎么算不在这里（`grouping`），标题怎么派生也不在这里（`eventtypes`），它只把结果记下来。

- 一个 `(project_id, fingerprint)` 就是一个 Issue。命中就 `count + 1`、刷 `last_seen` 与 `level`；未命中整行插入。
- `title` 与 `location` 只在首次插入时写，之后不随事件变。首次事件残缺就会一直残缺，不做 backfill。
- `status` 目前只有三个值，转换不设限制：把 `resolved` 改回 `unresolved` 不记录是哪次 release 引起的。回归判定等有 release 语义时再加。
- 行与 Issue 之间的互转是 `schema.ts` 里一个 `decodeTo`，不另写映射函数；读回走解码，脏行（比如手工改成非法 `status`）是 `Corrupt`，不猜。
- 不知道事件本体，不知道 HTTP；`events.issue_id` 由调用方带着写。
- 与 `eventstore` 共用一个库，但迁移记录表分开（`__drizzle_migrations_issues`），两包各自生成与执行迁移。
- 方法要求调用方提供 `Db`，实现里不自建连接：计数与 `events` 的插入必须落在同一事务里，否则事件写失败时计数已经加上去了。
