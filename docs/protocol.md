# 接入协议

参考 [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/) 与 [Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/)。

## 端点与鉴权

- 上报 `POST /api/:projectId/envelope/`；探活 `GET /health`。
- `sentry_key` 从查询参数与 `X-Sentry-Auth` 合并读取，请求头优先；须属于路径中的启用项目且 key 启用。
- `sentry_version` 可省略，提供时必须为 `7`。Envelope 头 `dsn` 不作为鉴权来源。
- 忽略 `content-type`，支持 gzip；解压后请求体上限默认 `1 MiB`，不依赖 `content-length`。

## 解帧与字段

按 `\n` 解帧，支持显式 length 与单行隐式载荷；JSON 接受末尾 `\r`，显式长度后须为 `\n` 或结束。未知 item 正常解帧后忽略，其结构损坏仍导致整包失败。只映射第一个事件类 item（`event` 或 `transaction`），其余丢弃；transaction 载荷缺 `type` 时默认 `transaction`。`event_id` 载荷优先、其次 Envelope 头，缺失则生成；提供的值须为 32 位小写十六进制，非法返回 400。`timestamp` 无效或缺失取当前时间，明显未来时间在归一化时修正。`type` 缺省或 `default` 映射为 `error`。其余字段尽量保留，可选数组只丢非法项。

## 响应与错误

成功接收仅代表 inbox 已提交；同项目与 `event_id` 的重复接收不覆盖首次任务。错误响应为 RFC 9457 `application/problem+json`，`type` 区分类别，`detail` 说明原因，结构字段作为顶层扩展成员：`envelope-invalid` 带 `code`/`offset`，`payload-invalid` 带 `reason`，`unsupported-protocol-version` 带 `version`，`payload-too-large` 带 `limit`，`rate-limited` 带 `limit`/`retry_after`。未知路径返回 404。

## 用量与限流

每次判定记一条用量：接收、限流、非法（解析失败、item 超量）与 `client_report` 自报丢弃；outcome category 按 item/payload 区分 `error` 与 `transaction`。项目配置 `event_quota_per_hour` 时，当前自然小时已接收数量达到配额即返回 429，并带 `X-Sentry-Rate-Limits: <retry_after>:<category>:project:quota_exceeded`，`retry_after` 为到下一整点的秒数；error 与 transaction 共用小时配额。`client_report` 在配额判断前处理，限流期间仍记账；只有含 `event` 或 `transaction` item 的 envelope 可能被限流。超过 100 个 item 整包 400（`too_many_items`）。其余 REST 端点由 `@watchpost/contract` 定义，见 api 的 `/docs`。

## 产物与 Release

兼容 `sentry-cli` 与 `sentry sourcemaps upload`，路径沿用 `/api/0/`：

- `GET /api/0/organizations/:reference/chunk-upload/` 返回 chunk 参数；`accept` 含 `artifact_bundles_v2` 时 CLI 走产物包流程。
- `POST` 同一路径传 multipart（part 名 `file`，文件名为内容 sha1，服务端重算校验）。
- `POST .../artifactbundle/assemble/` 提交 `{checksum, chunks, projects, version?, dist?}`，返回 `{state, missingChunks, detail}`；`created` 即成功，同 checksum 返回 `ok`。
- `GET /api/0/organizations/:reference/` 解析组织。`:reference` 接受 slug 或 uuid，鉴权用 Bearer token 或会话，读需 `project:read`，写需 `project:write`。产物只按 debug id 索引，详见 [Source Maps](source-maps.md)。

控制台内部 API（`/api/:projectId/...`，Bearer 或会话）：

- 产物：`GET /artifact-bundles`（`query`/`cursor`/`limit`）、`GET /artifact-bundles/:bundleId`、`DELETE /artifact-bundles/:bundleId`（多项目包只解绑当前项目，独占则整包删除）。
- Release：`GET /releases`、`GET|PATCH /releases/:version`、`GET .../commits|files|deploys`、`GET /issues/:issueId/releases`；`PATCH /issues/:issueId` 的 `resolvedInNextRelease` 写重开闸门，见 [Release](releases.md)。
- `sentry-cli` 发布端点：`GET repos/` 返回空数组；`POST releases/` 幂等创建；`GET|PUT|DELETE releases/:version/` 更新并管理归档/提交（`refs` 仅接受空数组，删除有未解决 Issue 关联时 400）；`GET .../commits/`、`GET .../previous-with-commits/`、`GET|POST .../deploys/`。语义见 [Release](releases.md)。

事件正文按 SDK 上报保留（脱敏后），落库前按[脱敏](scrubbing.md)处理并写入 `raw.version`。当前不支持单 item 体积上限、附件、独立 span envelope item 与采样，边界见[路线图](roadmap.md)。[请求样本](samples/envelope-raw.txt) 由 `vp run capture-envelope` 生成。
