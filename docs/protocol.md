# 接入协议

参考 Sentry [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/) 与 [Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/)。内部 REST 契约见 `@watchpost/contract` 与 api `/docs`。

## 上报与鉴权

- `POST /api/:projectId/envelope/` 接收上报，`POST /api/:projectId/crons/:slug/checkin` 接收轻量 HTTP Cron 签到（同 DSN `sentry_key` 鉴权），`GET /health` 探活。
- `sentry_key` 从查询参数与 `X-Sentry-Auth` 合并读取（请求头优先），须属启用项目的启用 key；`sentry_version` 提供时须为 `7`；Envelope 头 `dsn` 不参与鉴权。
- 忽略 `content-type`，支持 gzip；解压后整包体积上限默认 `10 MiB`（单 event/transaction item 上限 `1 MiB`，单 attachment 上限 `10 MiB`），不依赖 `content-length`。

## 解帧与映射

按 `\n` 解帧，支持显式 length 与单行隐式载荷；JSON 接受末尾 `\r`，显式长度后须为 `\n` 或结束。未知 item 正常解帧后忽略，结构损坏则整包 400。只映射第一个 `event` 或 `transaction` item；`event_id` 载荷优先、其次头、缺失生成（非法 32 位十六进制返回 400）；`timestamp` 无效取当前时间并钳制未来时间；`transaction` item 缺 `type` 映射为 `transaction`，其余缺省或 `default` 映射为 `error`。同时解析 `attachment`、`feedback` / `user_report` 与 `check_in`（Cron 签到，支持 `monitor_config` 自动创建/更新与全零 `check_in_id` 匹配最新 `in_progress`）item。正文脱敏见[脱敏](scrubbing.md)，样本见 `tests/fixtures/envelope/`。

## 响应、用量与限流

- 成功仅表示 inbox 已提交，同 `(project_id, event_id)` 重复上报不覆盖首次任务；错误为 RFC 9457 `application/problem+json`（结构字段平铺顶层）。
- 每次判定记一条 `ingest_outcomes`（按 item/payload 区分 `error`/`transaction`）；`client_report` 在配额判断前处理，限流期间仍记账。
- error（含 `default`）与 transaction 按项目各自自然小时配额独立限流，超限返回 429 与 `X-Sentry-Rate-Limits: <retry_after>:<category>:project:quota_exceeded`（`retry_after` 至下一整点）；超过 100 个 item 整包 400。

## `sentry-cli` 兼容（`/api/0/`）

- 产物上传：`GET|POST /api/0/organizations/:reference/chunk-upload/`（`accept` 含 `artifact_bundles_v2`）与 `POST .../artifactbundle/assemble/`（`created` 即成功，重复 checksum 返回 `ok`），只按 debug id 索引，见 [Source Maps](source-maps.md)。
- Release：`GET repos/` 返回空数组，`POST releases/`、`GET|PUT|DELETE releases/:version/`、`GET .../commits/`、`GET .../previous-with-commits/`、`GET|POST .../deploys/`（`refs` 仅接受空数组，有未解决 Issue 关联禁止删除），语义见 [Release](releases.md)。
- `:reference` 接受组织 slug 或 uuid，支持 Bearer 与会话（读 `project:read`，写 `project:write`）。
