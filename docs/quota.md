# 用量与限流

覆盖接入结果（`ingest_outcomes`）与项目配额。过滤在配额前执行，见 [filtering.md](filtering.md)。

## 用量记账

- 接入结果沿用 Sentry `Outcome`；`ingest_outcomes` 按 `(project_id, bucket, category, outcome, reason)` 分钟桶预聚合写入（`ON CONFLICT DO UPDATE` 累加 `quantity`），不保留逐事件 `event_id` 明细。
- 每次判定必须记 `ingest_outcomes`（按 item/payload 区分 `error` 与 `transaction`），计数与记录同源。
- Relay 默认每秒批量刷盘、停机同步落库，配额合并未落盘增量；单次刷盘拆出的所有 SQL 批次必须同事务提交，避免部分成功后整批回填重复计数。
- `client_report` 须在配额判定前记账，限流不得吞掉 SDK 自报丢弃。
- 分桶对照 Relay `relay-server/src/services/outcome/service.rs`，以 Postgres 替代 Kafka + ClickHouse。

## 项目配额

仅含 `event` 或 `transaction` item 的 envelope 参与按项目自然小时独立配额，同一项目与类别的配额判定、入队与 `accepted` 记账在同一临界区串行完成，避免并发请求同时通过配额检查。
