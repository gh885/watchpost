# inbox

重复接收不覆盖首次任务；完成记录也是去重记录，缩短清理窗口前须确认去重需求。

`complete` 与 `fail` 需要 `Db`，由调用方在 `Database.transaction` 内提供事务连接；任务确认与事件、Issue 写入必须同事务。失败更新须校验令牌，防止旧消费者覆盖新租约。`complete`/`fail`/`exhaust` 返回布尔，`false` 表示行已不属于本次领取，调用方放弃且不写 `last_error`。次数用尽走 `exhaust`：只把行改成 `failed` 并释放租约，保留最后一次真实失败。

载荷 `version` 是字面量；结构不兼容变更时递增，消费端按 version 解码。

`ingest_outcomes` 是接入判定的流水：每次接收、限流、非法与 SDK 自报丢弃各记一条，不预聚合。用量查询与配额判断都从这张表算，不引入第二套计数。结果词汇沿用 Sentry 的 `Outcome`，用量只展示 `accepted`、`rate_limited`、`invalid`、`client_discard` 四类，新增展示类别要先扩 `UsageBucket`。限量记录与事件保留期同寿。
