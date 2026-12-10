# inbox

重复接收不覆盖首次任务；完成记录也是去重记录，默认按 `WORKER_INBOX_RETENTION_DAYS`（30 天）清理，缩短窗口前须确认去重需求。

`complete` 与 `fail` 需要 `Db`，由调用方在 `Database.transaction` 内提供事务连接；任务确认与事件、Issue 写入必须同事务，过期租约使业务回滚。失败更新须校验令牌，防止旧消费者覆盖新租约。

载荷 `version` 是字面量；结构不兼容变更时递增，消费端按 version 解码。
