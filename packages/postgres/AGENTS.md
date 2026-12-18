# postgres

仅此包创建数据库连接。需要加入调用方事务的 store 方法在调用时解析 `Db`，不能在 Layer 装配时捕获连接（允许 Db 依赖泄漏诊断）；启动连接失败视为缺陷。连接层查询标识符转 snake_case、结果转 camelCase，better-auth 裸查询依赖双向转换。DDL 与迁移归持表包。

驱动与解码异常经本包折口收口：`atDatabase` 把 drizzle / `effect/sql` 故障折成 `UnavailableError`，`atDecode` 把编解码故障折成 `CorruptError`，两者把原始 `Cause` 打进日志，失败值不带 `cause`。`Database.transaction` 折体内查询故障并保留调用方失败类型。租约类方法返回布尔（`false` = 行已不属于本次领取），不把租约丢失做成错误类型。

行 Schema 一律由 `drizzle-orm/effect-schema` 生成（`createSelectSchema`/`createInsertSchema`/`createUpdateSchema`），不手写：列上不写 `$type` 品牌，品牌只在领域 Schema 解码时产生；`$type` 只留给 jsonb 载荷与数组字面量。可空列的 Option 转换写在 `Schema.Struct` 覆盖字段上，不要放进列 refinement（否则解出 `Option | null`）。日期列用 `epochSeconds`/`epochMillis`，投影查询在 select 用领域字段名别名配 `epochOf`；写入用 `Schema.encode` 生成 `.values()`/`.set()`，不在调用处写 `Option.getOrNull` 与日期换算；drizzle 数组列用 mutable 数组（`Schema.mutable(Schema.Array(...))`）。需要 SQL 表达式的更新（自增、coalesce、array_agg）与 bytea 写入仍手写。
