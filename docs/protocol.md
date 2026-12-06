# 接入协议

本文描述当前实现；协议参考 [Envelopes](https://develop.sentry.dev/sdk/foundations/envelopes/) 与 [Authentication](https://develop.sentry.dev/sdk/foundations/transport/authentication/)。

## 端点与鉴权

- 上报：`POST /api/:projectId/envelope/`；探活：`GET /health`。
- `sentry_key` 从查询参数与 `X-Sentry-Auth` 合并读取，请求头优先；必须属于路径中的启用项目，且 key 本身启用。
- `sentry_version` 可省略，提供时必须为 `7`。Envelope 头 `dsn` 不作为鉴权来源。
- 忽略 `content-type`，支持 gzip；解压后请求体上限默认 `1 MiB`，不依赖 `content-length`。

## 解帧

按 `\n` 解帧，支持显式 length 和单行隐式载荷。JSON 接受末尾 `\r`，显式长度载荷后必须为 `\n` 或结束。

未知 item 正常解帧后忽略；其结构损坏仍会导致整包失败。只映射第一个 `event` item，其他类型不处理。

## 字段

| 字段                                          | 行为                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------- |
| `event_id`                                    | 载荷优先，其次 Envelope 头，缺失则生成；提供的值必须为 32 位小写十六进制  |
| `timestamp`                                   | 秒，范围 0–253402300799；无效或缺失取当前时间，明显未来时间在归一化时修正 |
| `type`                                        | 接受 error/default/transaction/generic；缺省或 default 映射为 error       |
| `level`、`platform`、`environment`、`release` | 非法可选值丢弃                                                            |
| `message`、`logentry`                         | 映射为 formatted/template/params；优先 message，参数渲染由归一化完成      |
| `exception.values[]`                          | 保留 type、value、stacktrace.frames；无 type/value 的项丢弃               |
| `frames[]`                                    | 保留 filename、abs_path、function、lineno、colno、in_app；无路径的帧丢弃  |
| `contexts`                                    | 仅保留 trace.trace_id/span_id                                             |
| `fingerprint`                                 | 字符串数组，支持自定义与 `{{ default }}`                                  |

其余字段丢弃。可选数组只丢非法项；非法 event_id 或无法解码的事件返回 400。

载荷 type=transaction 可被解码，不代表支持性能监控：正常 `transaction` item 仍被忽略。

## 响应

| 状态 | 含义                                                                       |
| ---- | -------------------------------------------------------------------------- |
| 200  | inbox 已提交，返回 `{"id":"<event_id>"}`；无 event item 返回 `{"id":null}` |
| 400  | 协议版本、解帧或事件字段错误                                               |
| 401  | 缺少鉴权信息                                                               |
| 403  | 项目或采集 key 无效、已禁用                                                |
| 413  | 请求体超限                                                                 |
| 500  | 项目配置数据损坏                                                           |
| 503  | 配置或接收存储不可用，可重试                                               |

成功接收不代表已完成处理；同项目与 event_id 的重复接收不覆盖首次任务。错误响应为 RFC 9457 `application/problem+json`，以 `type` 区分类别，`detail` 描述原因；解帧错误的 `context` 带 code 与 offset，事件映射错误带 reason。未知路径返回 404。

## 范围与样本

尚不支持 item 独立大小限制、限流响应、附件、user/request/tags/breadcrumbs、mechanism、源码片段与完整 contexts。浏览器 SDK 尚未验证。

[请求样本](samples/envelope-raw.txt) 由 `vp run capture-envelope` 使用 Node SDK 生成；采集版本见依赖锁文件。
