# postgres

- 需要加入调用方事务的 store 方法按需解析 `Db` 或 `TxDb`（强制事务内执行的声明 `TxDb`），禁止在 Layer 装配时捕获连接。
- 连接层查询标识符转 snake_case、结果转 camelCase，better-auth 裸查询依赖双向转换。
- 驱动与解码故障经本包折口收口，原始 `Cause` 仅打日志，失败值不带 `cause`；租约丢失用布尔返回，不建错误类型。
- 行 Schema 一律由 `drizzle-orm/effect-schema` 生成，不手写：列上不写 `$type` 品牌（品牌只在领域 Schema 解码时产生，`$type` 只留 jsonb 与数组字面量）；可空列 Option 转换用完整字段 Schema 替换或 `Schema.Struct` 覆盖，勿放进列 refinement 回调（否则解出 `Option | null`）；写入优先走 `Schema.encode`（仅 SQL 表达式更新与 bytea 写入手写）。
