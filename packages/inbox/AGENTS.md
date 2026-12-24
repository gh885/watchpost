# inbox

- 按物理特征拆三条入站工作队列：`ingest_error_inbox`（低延迟 error）、`ingest_transaction_inbox`（高吞吐 transaction）、`ingest_item_inbox`（`attachment`/`feedback`/`check_in`，附件正文走可空 `bytea` 列）；`error`/`transaction` 共用窄表 `ingest_dedup` 承担 `(project_id, event_id)` 去重。
- `complete` 直接删除队列表行；缩短清理窗口前须确认去重需求；载荷 `version` 不兼容变更须递增。
- `complete` 返回 `false` 表示租约已失效，调用方必须回滚/放弃且不写 `last_error`。
- 接入结果词汇沿用 Sentry `Outcome`；`ingest_outcomes` 按 `(project_id, bucket, category, outcome, reason)` 分钟桶预聚合写入（`ON CONFLICT DO UPDATE` 累加 `quantity`），不保留逐事件 `event_id` 明细。
