# 接入协议

规范见官方文档，本文只写 Watchpost 的实现范围与取舍：

- Envelopes：<https://develop.sentry.dev/sdk/foundations/envelopes/>
- Authentication：<https://develop.sentry.dev/sdk/foundations/transport/authentication/>
- Rate Limiting：<https://develop.sentry.dev/sdk/foundations/transport/rate-limiting/>

## 端点

`POST /api/{project_id}/envelope/` 是唯一上报入口，`GET /health` 用于探活，其余路径 404。

- `content-type` 不参与判定。
- 请求体流式读到结束，不依赖 `content-length`。
- gzip 由中间件解压，解压后整包上限取 `MAX_BODY_BYTES`（默认 `1 MiB`），超限返回 413。

## 鉴权

`X-Sentry-Auth` 与查询参数合并后取 `sentry_key`，同名字段以请求头为准。`sentry_version` 可以省略，提供时必须为 `7`。

- 缺 `sentry_key`：403
- `sentry_version` 不是 `7`：400

当前只检查鉴权字段是否存在及协议版本，空的 `sentry_key` 也会通过。未实现：非空 key 校验；Envelope 头 `dsn` 作为鉴权来源；`sentry_key` 与 `project_id` 的归属校验（需要项目存储）。

## 解析

- 以 `\n` 分帧；JSON 头部和隐式 JSON 载荷末尾的 `\r` 作为 JSON 空白接受，显式长度载荷后的分隔符必须为 `\n` 或结束。
- 显式 `length` 与隐式长度都支持；item 载荷后必须是换行或结束。
- 未知 item 仍按头部与长度规则解帧，事件映射时忽略；损坏的未知 item 同样会导致整包解析失败。
- 头部的 `event_id`、`sent_at`、`dsn` 只保留字符串值，畸形字段丢弃。

## 事件

`event` item 映射为内部 Event，保留 `event_id`、`timestamp`、`type`、`level`、`platform`、`environment`、`release`、`message`、`exception`、`contexts.trace`、`fingerprint`，其余字段丢弃。

只处理第一个 `event` item；其他 item 类型忽略。其载荷的 `type` 为 `error`、`default`、`transaction`、`generic` 时入流，缺省或 `default` 映射为 `error`，其他值返回 400。

`event_id` 依次取载荷中的字符串、Envelope 头部中的字符串、新生成的无连字符 UUID。`timestamp` 无效或缺失时取当前时间（秒）；无效的 `level`、`platform`、`environment`、`release` 丢弃。

`exception.values[]` 只保留 `type`、`value`、`stacktrace.frames[]`，帧只留 `filename`、`abs_path`、`function`、`lineno`、`in_app`。缺 `filename` 与 `abs_path` 的帧、缺 `type` 与 `value` 的异常值整项丢弃；帧与异常值都空时整个字段丢弃。`mechanism`、`threads`、源码片段 `pre_context`/`context_line`/`post_context` 暂不保留。

`message` 为字符串时存为 `formatted`；参数化消息（SDK 发 `logentry: {message, params}`）存为 `template` 并保留 `params`，不渲染，渲染属于 `ingest`。`message` 优先于 `logentry`。

`contexts` 只留 `trace.trace_id`、`trace.span_id`。

未实现：单个 item 的独立大小上限；`user`、`request`、`tags`、`transaction`、`breadcrumbs` 与 `contexts` 其余项。

## 响应

成功 `200`，体为 `{"id":"<event_id>"}`，没有 event item 时为 `{"id":null}`。错误用 `400`（结构损坏或事件解不出）、`403`（缺鉴权）、`413`（超限），体为错误对象的编码结果 `{"_tag":"<错误类型>","detail":"<原因>"}`；`404` 与 `500` 为空体。

未实现：`429` 与 `X-Sentry-Rate-Limits` 限流响应头。

## SDK 实测偏差

`docs/samples/envelope-raw.txt` 是 `@sentry/node@11.21.0` 的真实请求（`vp run capture-envelope` 生成），用于手动验证解析器。规范没有强制、但会影响实现的点：

- 鉴权走查询参数，请求头没有 `content-type`、没有 `content-encoding`。
- 只有一个 item，且不声明 `length`。
- 10 KB 的事件也未压缩，chunked 传输。

## 未验证

浏览器 SDK 的请求形态（是否 gzip、是否用 `application/json` 承载 base64 envelope）；`/store/` 是否值得支持。
