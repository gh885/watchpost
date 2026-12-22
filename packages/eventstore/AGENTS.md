# eventstore

事件正文与索引分离：原文压缩存 `event_node`（`project_id` + `event_id`，语义同 Sentry nodestore），`events` 只存可查询投影与归组结果。读单个事件合并两处；正文缺失返回 `NotFound`，不降级为只有索引列；列表不读正文。`event_node.data` 解码必须宽容：缺 `version` 或新增可选字段按默认值读出，不能把历史正文解成 `Corrupt`。

`events.user_key` 是用户身份写入投影（username → email → id → ip 第一个存在的），统计只查它。`events.span_id` 是错误到 trace span 的投影，只接受小写 16 位十六进制；`listByTrace` / `countByTraces` 按项目集合与 `trace_id` 返回跨项目错误摘要与计数，不读正文；事务事件没有 `events` 行，正文仍写 `event_node`，由 `spans` 提供 trace 读取。

`prune` 按接收时间清理，索引行与正文同 cutoff、同批循环：先删索引行再删正文，避免列表可见但打不开；保留期由 worker 配置。重复事件由调用方用 `writeBody` 回写正文。Db 必须在调用时解析；脏数据返回 `Corrupt`。

事件搜索 AST 从 `@watchpost/issues` 根入口取；`list` 与 `selectIssueEvent` 都在 `events/search-conditions.ts` 用同一 SQL 条件过滤投影列与 `events.tags`，非法查询返回 `Invalid`，相对日期基准为窗口结束时间（缺省当前时间）；新增筛选走 `EventFilters`，不要只在 `list` 侧应用。`EventSummary`、`StoredEvent`、`Grouping` 的 Schema 单一来源在本包根入口；`./service` 只给服务端，`./db` 与 `./db/schema` 只给装配层与测试。
