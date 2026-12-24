# 接入协议

对照 Sentry [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/)、[Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/) 与 `sentry-cli` `/api/0/` 协议；内部 REST 契约见 `@watchpost/contract` 与 api `/docs`。

## 协议取舍与不变量

- **鉴权**：仅认启用项目的启用 `sentry_key`（请求头优先于查询参数），Envelope 头 `dsn` 不参与鉴权；不实现 `secret_key` 与私有 DSN；Relay 对成功鉴权结果做短 TTL 进程内缓存（默认 5 秒，失败不缓存，对照 Sentry Relay `relay-server/src/services/projects/cache/`，以单机短 TTL 替代 Redis/上游推送失效）。
- **解帧与容错**：未知 item 正常解帧后忽略，结构损坏或超限整包显式 400/429，不静默丢弃；每个 envelope 只映射第一个 `event` 或 `transaction` item；忽略 `content-type`，解压后按实际字节限流，不信任 `content-length`。
- **提交与去重**：上报成功仅表示对应入站队列（`ingest_error_inbox` / `ingest_transaction_inbox` / `ingest_item_inbox`）已持久提交，同 `(project_id, event_id)` 重复上报由 `ingest_dedup` 拦截不覆盖首次任务；事件在配额判定前先按 `sent_at` 偏移校验时间戳范围（早于 90 天或 1970 年直接 400 记 `event_too_old`）与事务 `trace_id`/`span_id`（缺或非法直接 400 记 `invalid_transaction`）；入队前完成时钟漂移修正（`|received_at - sent_at| >= 55min`）、客户端 IP（`{{auto}}`/`infer_ip=auto`）与 UA/Client Hints 上下文补齐、`raw` 裁剪与脱敏，队列不承载原始敏感载荷，worker 符号化后再归一化（不重跑入站上下文与时钟修正）同步符号化帧与 `raw`。
  - 对照 Sentry Relay：`relay-event-normalization/src/clock_drift.rs`、`validation.rs`、`normalize/user_agent.rs`、`trimming.rs`、`event.rs`（`normalize_ip_addresses`）与 `relay-server/src/extractors/forwarded_for.rs`；不适用部分：不做 `_meta`/EventError 注解、不做 GeoIP 查找、UA 解析改用零依赖 `bowser`（不引入 Rust `uap-core` 正则表）。
- **来源白名单与入站过滤**：
  - 鉴权后按项目 `allowed_domains` 校验请求头 `Origin`（回退 `Referer`）；空列表表示不限制，非空时要求协议/主机（支持标签边界子域通配与端口）命中至少一条规则，否则拒绝 403 并记 `outcome = "invalid"`、`reason = "cors"`。
  - 过滤规则（内置 `localhost`、`browser_extensions`、`web_crawlers` 与自定义 `client_ips`、`releases`、`error_messages`、`ignore_transactions`）在基础校验之后、配额判定之前执行；命中时返回 200 `{ id }`（不触发 SDK 重试），记 `outcome = "filtered"` 及对应 reason（`ip-address`/`release-version`/`error-message`/`browser-extensions`/`localhost`/`web-crawlers`/`filtered-transaction`），不消耗配额且跳过附件持久化与事件入队。
  - 对照 Sentry Relay：`relay-filter/src/origin.rs`、`common.rs`、`config.rs`、`client_ips.rs`、`releases.rs`、`error_messages.rs`、`localhost.rs`、`browser_extensions.rs`、`web_crawlers.rs`、`transaction_name.rs`；不适用部分：空 `allowed_domains` 视为不限制而非全拒（保持存量项目与默认集成行为），暂不内置 `legacy-browsers` 规则集，glob 匹配改用线性双指针实现（不构造动态 `RegExp` 以杜绝 ReDoS）。
- **用量与限流**：每次判定必须记 `ingest_outcomes`（按 item/payload 区分 `error` 与 `transaction`，按 `(project_id, bucket, category, outcome, reason)` 分钟桶预聚合写入，Relay 进程内默认每秒批量刷盘且停机同步落库，配额计数合并未落盘增量，以 Postgres 分钟桶 upsert 替代 Sentry Kafka + ClickHouse outcomes 管线），计数与记录同源；`client_report` 须在配额判定前记账，限流不得吞掉 SDK 自报丢弃；仅含 `event` 或 `transaction` item 的 envelope 参与按项目自然小时独立配额。
- **`sentry-cli` `/api/0/` 偏差**：
  - 端点沿用 Sentry camelCase 与 ISO 时间（内部 API 用 snake_case 与 unix 秒）。
  - `artifactbundle/assemble/` 返回 `created` 即视为成功（仅重复 checksum 返回 `ok`）；只按 debug id 索引，无 release + url 兜底；无 debug id 的 bundle 照收（`has_debug_ids = false`）以免未配 `inject` 的 CLI 上传全败。
  - `GET repos/` 固定返回空数组；无 SCM 集成，非空 `refs`/`headCommits` 返回 400（迫使 `sentry-cli --auto` 回退本地提交）；删除保护以「无未解决 Issue 关联」近似 Sentry `first_release` 闸门。
