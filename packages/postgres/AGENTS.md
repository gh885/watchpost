# packages/postgres

数据库连接的唯一持有者。`drizzle` 只在这里被实例化一次，其他包拿 `Db` 用。

两个服务，差别只在「是不是事务里的连接」：

- `Database`：连接池，`transaction(body)` 把 `body` 放进一个事务，事务里的 `Db` 换成 `tx`。
- `Db`：当前作用域的查询接口（`insert` / `select` / `update` / `delete`）。

调用方默认用连接池的 `Db`，需要原子性时把多条写包进 `Database.transaction`。store 的方法要求 `Db` 而不是在 Layer 里捕获连接，正是为了让它能跟着事务走 —— 这是该诊断的已知取舍，所以两个 store 上都标了 `@effect-expect-leaking Db`。

- 不提供迁移：DDL 属于各自的包，`drizzle-kit` 直接读 `drizzle.config.ts`，与这里的连接无关。
- 启动连不上库算缺陷（`Layer.orDie`）。
