# 接入协议

协议参考 [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/) 与 [Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/)。

## 端点与鉴权

- 上报：`POST /api/:projectId/envelope/`；探活：`GET /health`。
- `sentry_key` 从查询参数与 `X-Sentry-Auth` 合并读取，请求头优先；必须属于路径中的启用项目，且 key 本身启用。
- `sentry_version` 可省略，提供时必须为 `7`。Envelope 头 `dsn` 不作为鉴权来源。
- 忽略 `content-type`，支持 gzip；解压后请求体上限默认 `1 MiB`，不依赖 `content-length`。

## 解帧

按 `\n` 解帧，支持显式 length 和单行隐式载荷。JSON 接受末尾 `\r`，显式长度载荷后必须为 `\n` 或结束。

未知 item 正常解帧后忽略；其结构损坏仍会导致整包失败。只映射第一个 `event` item，其余类型解码后丢弃——`transaction` 能解码不代表支持性能监控。

## 字段

`event_id` 载荷优先，其次 Envelope 头，缺失则生成；提供的值必须为 32 位小写十六进制，非法返回 400。`timestamp` 无效或缺失取当前时间，明显未来时间在归一化时修正。`type` 缺省或 `default` 映射为 `error`。

其余字段丢弃。可选数组只丢非法项。

## 响应

成功接收仅代表 inbox 已提交，不代表已完成处理；同项目与 event_id 的重复接收不覆盖首次任务。错误响应为 RFC 9457 `application/problem+json`，以 `type` 区分类别，`detail` 描述原因。结构字段直接作为扩展成员平铺在顶层：解帧错误 `envelope-invalid` 带 `code` 与 `offset`，事件映射错误 `payload-invalid` 带 `reason`，协议版本不支持 `unsupported-protocol-version` 带 `version`，事件超限 `payload-too-large` 带 `limit`，配额限流 `rate-limited` 带 `limit` 与 `retry_after`。未知路径返回 404。

## 用量与限流

每次判定记一条用量：接收、限流、非法（事件解析失败、item 超量）与 `client_report` 自报丢弃。项目配置了小时配额（`event_quota_per_hour`）时，当前自然小时已接收数量达到配额即返回 429，并带 `X-Sentry-Rate-Limits: <retry_after>:error:project:quota_exceeded`，`retry_after` 为到下一个整点的秒数。

`client_report` 在配额判断之前处理，限流期间仍然记账；只有包含 `event` item 的 envelope 才可能被限流。一个 envelope 超过 100 个 item 时整包返回 400（`too_many_items`）。

项目与组织级的告警、用量等 REST 端点由 `@watchpost/contract` 定义，见 api 的 `/docs`。

## 产物上传

兼容 `sentry-cli` 与 `sentry sourcemaps upload` 的产物上传协议，路径沿用 Sentry 的 `/api/0/`：

- `GET /api/0/organizations/:reference/chunk-upload/`：返回 `url`、`chunkSize`、`chunksPerRequest`、`maxFileSize`、`maxRequestSize`、`concurrency`、`hashAlgorithm`、`compression` 与 `accept`。`accept` 含 `artifact_bundles_v2` 时 CLI 才走产物包流程。
- `POST` 同一路径：multipart，part 名 `file`，文件名是 chunk 内容的 sha1，服务端重算校验。
- `POST /api/0/organizations/:reference/artifactbundle/assemble/`：`{checksum, chunks, projects, version?, dist?}`，返回 `{state, missingChunks, detail}`。缺 chunk 返回 `not_found` 与缺的列表，组装成功返回 `created`，同 checksum 已存在返回 `ok`。
- `GET /api/0/organizations/:reference/`：组织元信息，CLI 用它解析组织。

`:reference` 接受组织 slug 或 uuid，鉴权用同一套 Bearer token 或会话，要求 `project:write`。产物只按 debug id 索引，`version`/`dist` 仅记录，详见 [Source Maps](source-maps.md)。

控制台读产物走内部 HTTP API（`/api/:projectId/...`，Bearer token 或会话，读取要求 `project:read`，删除要求 `project:write`）：

- `GET /api/:projectId/artifact-bundles`：`query` 匹配上传 ID、release、dist 或 debug id，加 `cursor` 与 `limit`，返回 `{bundles, nextCursor}`，按上传时间倒序。
- `GET /api/:projectId/artifact-bundles/:bundleId`：`{bundle, files}`，`files` 带路径、URL、类型、debug id 与解压后大小。
- `DELETE /api/:projectId/artifact-bundles/:bundleId`：多项目共用的包只解绑当前项目，独占则整包删除。

写入侧的事件在落库前完成脱敏，读到的正文只有脱敏版本，规则见[脱敏](scrubbing.md)。

Release 走同一套内部 API：

- `GET /api/:projectId/releases`：`query` 匹配版本、`cursor` 与 `limit`，返回 `{releases, nextCursor}`，按 `coalesce(released_at, created_at)` 倒序。
- `GET /api/:projectId/releases/:version`：单个 Release 的 `created_at`、`released_at`、`url`、`status`、`first_seen`、`last_seen`、`new_groups`、`commit_count`、`deploy_count`。
- `PATCH /api/:projectId/releases/:version`：`{status}` 归档或恢复 Release。
- `GET /api/:projectId/releases/:version/commits`、`/files`、`/deploys`：提交列表、按提交汇总的改动文件、该项目可见的部署记录。
- `GET /api/:projectId/issues/:issueId/releases`：该 Issue 出现过的 Release 与环境。
- `PATCH /api/:projectId/issues/:issueId` 的 `resolvedInNextRelease`：解决时写重开闸门，见 [Release](releases.md)。

兼容 `sentry-cli` 的发布管理端点同样在 `/api/0/organizations/:reference/` 下，scope 与产物上传一致（读取 `project:read`，写入 `project:write`）：

- `GET repos/`：返回空数组；没有代码仓库集成时 CLI 据此回退到本地 Git 提交。
- `POST releases/`：按版本幂等创建 Release，`projects` 接受项目 slug 或 id；已有 Release 同时带 `status` 时更新归档状态。
- `GET|PUT|DELETE releases/:version/`：更新 `dateReleased`、`url`、`status`、`commits`；`refs` 仅接受空数组表示清空提交，非空返回 400；DELETE 遇到未解决 Issue 关联返回 400。
- `GET releases/:version/commits/`、`GET releases/:version/previous-with-commits/`：提交列表与最近一个有提交的 Release（无则返回 `{}`）。
- `GET|POST releases/:version/deploys/`：部署列表与创建部署。

## 范围与样本

事件正文按 SDK 上报原样保留（含 user、request、tags、breadcrumbs、mechanism、contexts 与源码片段），落库前按[脱敏](scrubbing.md)处理并写入存储版本 `version`。当前不支持单 item 体积上限与附件，能力边界见[路线图](roadmap.md)。

[请求样本](samples/envelope-raw.txt) 由 `vp run capture-envelope` 用 Node SDK 生成；采集版本见依赖锁文件。
