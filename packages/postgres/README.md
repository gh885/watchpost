# @watchpost/postgres

PostgreSQL 连接与事务：`live({ url })` 提供 `Database`（连接池）与 `Db`（当前作用域，可能是事务里的连接）。

```ts
const database = yield * Database;

yield *
  database.transaction(
    Effect.gen(function* () {
      const issueId = yield* issues.record(input);
      yield* events.insert(event, issueId);
    }),
  );
```

`Database.transaction` 里的 `Db` 是事务连接；事务外是连接池。失败即回滚，两层写入不会半途生效。
