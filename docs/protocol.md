# 接入协议

对照 Sentry [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/)、[Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/) 与 `sentry-cli` `/api/0/` 协议；内部 REST 契约见 `@watchpost/contract` 与 api `/docs`。入站过滤见 [filtering.md](filtering.md)，用量与限流见 [quota.md](quota.md)，`sentry-cli` 端点偏差见 [sentry-cli.md](sentry-cli.md)，队列与重放见 [domains/ingest.md](domains/ingest.md)。

## 鉴权

仅认启用项目的启用 `sentry_key`（请求头优先于查询参数），Envelope 头 `dsn` 不参与鉴权；不实现 `secret_key` 与私有 DSN。Relay 对成功鉴权结果做短 TTL 进程内缓存（默认 5 秒，失败不缓存；对照 Sentry Relay `relay-server/src/services/projects/cache/`，以单机短 TTL 替代 Redis/上游推送失效）。

## 解帧与容错

未知 item 正常解帧后忽略；结构损坏或超限整包显式 400/429，不静默丢弃。每个 envelope 只映射第一个 `event` 或 `transaction` item；忽略 `content-type`，解压后按实际字节限流，不信任 `content-length`。

## 提交、校验与归一化

- **提交与去重**：上报成功仅表示对应入站队列已持久提交；同 `(project_id, event_id)` 重复上报由 `ingest_dedup` 拦截，不覆盖首次任务。去重记录的完整生命周期见 [domains/ingest.md](domains/ingest.md#上报重放与清理)。
- **时间戳与标识校验**：事件在配额判定前先按 `sent_at` 校验时间戳范围（早于 90 天或 1970 年直接 400 记 `event_too_old`）与事务 `trace_id`/`span_id`（缺失或非法直接 400 记 `invalid_transaction`）。
- **入队前归一化**：完成时钟漂移修正（`|received_at - sent_at| >= 55min`）、客户端 IP（`{{auto}}`/`infer_ip=auto`）与 UA/Client Hints 补齐、`raw` 裁剪与脱敏；队列不承载原始敏感载荷。事件与 span 时间戳接受 Unix 秒或 RFC3339 字符串，缺省事件 `timestamp` 在漂移修正后取接收时刻而非随漂移偏移，breadcrumbs 与 spans 的数值和字符串时间戳均同步修正，feedback 载荷时间戳同样随漂移修正、缺省取接收时刻；worker 符号化后再归一化（不重跑入站上下文与时钟修正）。

对照 Sentry Relay：`relay-event-normalization/src/clock_drift.rs`、`validation.rs`、`normalize/user_agent.rs`、`trimming.rs`、`event.rs`、`relay-server/src/extractors/forwarded_for.rs`；不适用：不做 `_meta`/EventError 注解、不做 GeoIP、UA 解析改用 `bowser`。
