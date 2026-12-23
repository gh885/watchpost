# inbox

- 完成记录同时承担去重，缩短清理窗口前须确认去重需求；载荷 `version` 不兼容变更须递增。
- `complete`/`fail` 必须在调用方 `Database.transaction` 内与业务写入同事务执行；返回 `false` 表示租约已失效，调用方必须回滚/放弃且不写 `last_error`。
- 接入结果词汇沿用 Sentry `Outcome`。
