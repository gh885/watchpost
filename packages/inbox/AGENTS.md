# inbox

重复接收不覆盖首次任务；完成记录也是去重记录，缩短清理窗口前确认去重需求。`complete`/`fail` 需要 `Db`，由调用方在 `Database.transaction` 内提供连接；任务确认与事件、Issue 写入同事务。失败更新校验令牌防旧消费者覆盖新租约；`complete`/`fail`/`exhaust` 返回布尔，`false` 表示行已不属于本次领取，调用方放弃且不写 `last_error`。次数用尽走 `exhaust`：改成 `failed`、释放租约、保留最后真实失败。载荷 `version` 是字面量，不兼容变更时递增。

`ingest_outcomes` 是接入判定流水：接收、限流、非法与 SDK 自报丢弃各记一条，不预聚合；用量查询与配额都从这张表算。结果词汇沿用 Sentry `Outcome`，用量只展示 `accepted`、`rate_limited`、`invalid`、`client_discard`，新增展示类别先扩 `UsageBucket`；记录与事件保留期同寿。
