# eventstore

payload 是归一事件真相；标题、位置和索引列是写入投影，不用于重建事件。列表不读完整载荷，查询始终限定项目。

重复事件返回 `DuplicateEvent`，让调用方回滚业务事务。Db 必须在调用时解析；脏数据返回 Corrupt，不降级为部分事件。

迁移记录表为 `__drizzle_migrations_events`。
