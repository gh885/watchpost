# eventstore

事件正文与索引分离。原文压缩后存 `event_node`（按 `project_id` + `event_id`，语义等同 Sentry 的 nodestore）；`events` 只存可查询的投影列与归组结果，不存正文。

读单个事件要合并两处：`events` 行 + `event_node` 正文。正文缺失返回 `NotFound`，不降级为只有索引列的事件；列表接口不读正文。`event_node.data` 是压缩的 `RawEvent` 记录，解码必须宽容：缺 `version` 或新增可选字段都按默认值读出，不能把历史正文解成 `Corrupt`。

`events.user_key` 是用户身份的写入投影（username → email → id → ip 取第一个存在的），统计只查这一列，不回表正文。

`prune` 按接收时间清理，与 `events` 索引行同一 cutoff、同一批循环：先删索引行再删正文，避免列表可见但打不开。保留期由 worker 配置。重复事件由调用方用 `writeBody` 回写正文。Db 必须在调用时解析；脏数据返回 `Corrupt`。

事件搜索 AST 从 `@watchpost/issues` 根入口取得；`list` 与 `selectIssueEvent` 都在 `events/search-conditions.ts` 用同一份 SQL 条件过滤投影列与 `events.tags`，非法查询返回 `Invalid`，相对日期的基准是窗口结束时间（缺省为当前时间）。`query` 与 environment/release/start/end 一样走 `EventFilters`，新增筛选入口时不要只在 `list` 侧应用。

`EventSummary`、`StoredEvent`、`Grouping` 的规范 Schema 单一来源在 `@watchpost/eventstore` 根入口，存储与契约都引用它。`./service` 只给服务端用，`./db` 与 `./db/schema` 只给装配层与测试用。
