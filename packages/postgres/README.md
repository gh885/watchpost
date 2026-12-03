# postgres

`live({ url })` 提供连接池 `Database` 和当前查询作用域 `Db`。`Database.transaction(effect)` 注入事务连接，失败回滚；迁移由持表包管理。
