# traces

transaction 是 trace 的根 span，不是 Issue：不归组、不创建 Issue，只写 `spans` 与 `event_node` 正文；错误走 Issue 链路，经 `trace_id`/`span_id` 关联回 trace。投影沿用 Sentry `snuba/trace.py`：根 span `is_transaction` 为 true，子 span 通过 `parent_span_id` 组成森林（一条 trace 可有多个事务段）。

`spans` 按 `(project_id, trace_id, span_id)` 唯一，读取按 `project_id` 过滤，跨项目 trace 不支持；`transaction_event_id` 指向根事件。写入用 `onConflictDoNothing`，重复事务不覆盖已有行；去重仍由 `event_node` 与 `spans` 同事务提交保证。只存 trace 视图投影（`op`、`description`、起止时间、`status`、`tags`、`measurements`、`release`、`environment`），`measurements` 只写根 transaction 行，供 Trace Preview 绘制 Web Vitals 标记，完整 span 载荷留在 `event_node`；`prune` 按 `received_at` 与事件正文同 cutoff，过期后 trace 里只剩错误。时间戳用 `timestamp with time zone`，读写经 `epochSeconds`/`epochOf`；`start_timestamp` 缺省取事件 `timestamp`，结束不早于开始。错误关联只接受小写 16 位十六进制 `span_id`，脏值按无关联处理，不丢弃错误。

规范 Schema 与枚举在根入口；`./service` 只给服务端，`./db` 与 `./db/schema` 只给装配层与测试。浏览器通过 `@watchpost/contract` 读取 `TraceSpan`/`TraceResponse`，不直接依赖本包。
