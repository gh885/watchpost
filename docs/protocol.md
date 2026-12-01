# 接入协议

遵循 Sentry 官方规范，本文只写 Watchpost 的取舍：

- Envelopes：<https://develop.sentry.dev/sdk/foundations/envelopes/>
- Authentication：<https://develop.sentry.dev/sdk/foundations/transport/authentication/>
- Rate Limiting：<https://develop.sentry.dev/sdk/foundations/transport/rate-limiting/>

第一期只处理 `event` item，其余 item 丢弃并返回 200，避免 SDK 重试。

## 端点

`POST /api/{project_id}/envelope/`

- `content-type` 缺失或为 `text/plain`、`multipart/form-data`、`application/x-www-form-urlencoded` 时都按 Envelope 处理。
- 请求体流式读到结束，不依赖 `content-length`。
- `/store/`、`/minidump/`、`/unreal/`、`/security/` 返回 404。

## 鉴权

按 `X-Sentry-Auth` > 查询参数 > Envelope 头 `dsn` 的顺序取第一个可用来源。`sentry_version` 必须为 7；`sentry_key` 与路径中的 `project_id` 不匹配返回 401，全部缺失返回 403。

## 解析

- 只认 `\n`，出现 `\r` 视为损坏。
- item 有 `length` 时按字节数读取，其后必须是 `\n` 或结束；没有 `length` 时读到下一个 `\n`。隐式长度必须支持。
- 未知 item 类型跳过且不破坏后续解析。
- 接受 `content-encoding: gzip`，解压后再校验大小；不假设请求一定压缩。
- 上限：解压后整包 200 MiB，单个 event item 1 MiB。

## 响应

成功 `200`，体为 `{"id":"<event_id>"}`。错误用 `400`（结构损坏）、`401`/`403`（鉴权）、`413`（超限），体为 `{"detail":"<原因>"}`。

第一期只输出限流响应头，不做配额判定：`429` + `Retry-After` + `X-Sentry-Rate-Limits`，格式见官方文档。

## SDK 实测偏差

`docs/samples/envelope-raw.txt` 是 `@sentry/node@11.21.0` 的真实请求（`vp run capture-envelope` 生成），作为解析器的回归输入。规范没有强制、但会直接影响实现的点：

- 鉴权走查询参数，请求头没有 `content-type`、没有 `content-encoding`。
- 只有一个 item，且不声明 `length`。
- 10 KB 的事件也未压缩，chunked 传输。

## 支持矩阵

只解析 `event` item 中的 error 事件；其他 `event`、`session`、`client_report`、`attachment`、`transaction`、`check_in`、`profile`、`replay`、`statsd`、`metric_buckets` 均丢弃并返回 200。

## 内部事件字段

`eventtypes` 需覆盖 `event_id`、`timestamp`、`platform`、`level`、`logger`、`environment`、`release`、`dist`、`transaction`、`server_name`、`sdk`、`fingerprint`、`exception`、`message`、`logentry`、`tags`、`contexts`、`user`、`request`、`breadcrumbs`、`extra`、`modules`。未识别字段原样保留。

## 未验证

浏览器 SDK 的请求形态（是否 gzip、是否用 `application/json` 承载 base64 envelope）；`/store/` 是否值得支持。
