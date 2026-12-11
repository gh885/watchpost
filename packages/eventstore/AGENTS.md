# eventstore

事件正文与索引分离。原文压缩后存 `event_node`（按 `project_id` + `event_id`，语义等同 Sentry 的 nodestore）；`events` 只存可查询的投影列与归组结果，不存正文，也不用于重建事件。

读取单个事件要合并两处：`events` 行 + `event_node` 正文。正文缺失返回 `NotFound`，不降级为只有索引列的事件。列表接口不读正文。

`events.user_key` 是用户身份的写入投影（id → username → email → ip 依次取第一个存在的），统计只查这一列，不回表正文。

正文按接收时间清理（`prune`），与 `events` 索引行同一 cutoff、同一批循环：先删索引行再删正文，避免列表可见但打不开。保留期由 worker 配置。重复事件由调用方用 `writeBody` 回写正文，不丢原始载荷。Db 必须在调用时解析；脏数据返回 `Corrupt`。

`EventSummary`、`StoredEvent`、`Grouping` 的规范 Schema 单一来源在 `@watchpost/eventstore/model`，存储与契约都引用它，不另建投影。`./projection` 是只给服务端用的子路径。
