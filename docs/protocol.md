# 接入协议

对照 Sentry [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/)、[Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/) 与 `sentry-cli` `/api/0/` 协议；内部 REST 契约见 `@watchpost/contract` 与 api `/docs`。

## 协议取舍与不变量

- **鉴权**：仅认启用项目的启用 `sentry_key`（请求头优先于查询参数），Envelope 头 `dsn` 不参与鉴权；不实现 `secret_key` 与私有 DSN。
- **解帧与容错**：未知 item 正常解帧后忽略，结构损坏或超限整包显式 400/429，不静默丢弃；每个 envelope 只映射第一个 `event` 或 `transaction` item；忽略 `content-type`，解压后按实际字节限流，不信任 `content-length`。
- **提交与去重**：上报成功仅表示 `ingest_inbox` 已持久提交，同 `(project_id, event_id)` 重复上报不覆盖首次任务；事件在配额判定前先按 `sent_at` 偏移校验时间戳范围（早于 90 天或 1970 年直接 400 记 `event_too_old`）与事务 `trace_id`/`span_id`（缺或非法直接 400 记 `invalid_transaction`）；入队前完成时钟漂移修正（`|received_at - sent_at| >= 55min`）、客户端 IP（`{{auto}}`/`infer_ip=auto`）与 UA/Client Hints 上下文补齐、`raw` 裁剪与脱敏，队列不承载原始敏感载荷，worker 符号化后再归一化（不重跑入站上下文与时钟修正）同步符号化帧与 `raw`。
  - 对照 Sentry Relay：`relay-event-normalization/src/clock_drift.rs`、`validation.rs`、`normalize/user_agent.rs`、`trimming.rs`、`event.rs`（`normalize_ip_addresses`）与 `relay-server/src/extractors/forwarded_for.rs`；不适用部分：不做 `_meta`/EventError 注解、不做 GeoIP 查找、UA 解析改用零依赖 `bowser`（不引入 Rust `uap-core` 正则表）。
- **用量与限流**：每次判定必须记 `ingest_outcomes`（按 item/payload 区分 `error` 与 `transaction`），计数与记录同源；`client_report` 须在配额判定前记账，限流不得吞掉 SDK 自报丢弃；仅含 `event` 或 `transaction` item 的 envelope 参与按项目自然小时独立配额。
- **`sentry-cli` `/api/0/` 偏差**：
  - 端点沿用 Sentry camelCase 与 ISO 时间（内部 API 用 snake_case 与 unix 秒）。
  - `artifactbundle/assemble/` 返回 `created` 即视为成功（仅重复 checksum 返回 `ok`）；只按 debug id 索引，无 release + url 兜底；无 debug id 的 bundle 照收（`has_debug_ids = false`）以免未配 `inject` 的 CLI 上传全败。
  - `GET repos/` 固定返回空数组；无 SCM 集成，非空 `refs`/`headCommits` 返回 400（迫使 `sentry-cli --auto` 回退本地提交）；删除保护以「无未解决 Issue 关联」近似 Sentry `first_release` 闸门。
