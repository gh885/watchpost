# inbox

- `(project_id, event_id)` 去重由独立窄表 `ingest_dedup` 承担，`complete` 直接删除 `ingest_inbox` 队列表行；缩短清理窗口前须确认去重需求；载荷 `version` 不兼容变更须递增。
- `complete` 返回 `false` 表示租约已失效，调用方必须回滚/放弃且不写 `last_error`。
- 接入结果词汇沿用 Sentry `Outcome`。
