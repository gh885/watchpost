# Envelope 语料

- `*.envelope`：真实 SDK 捕获的字节级回归语料，供 `packages/envelope/test` 解帧测试使用，改动需保持线上格式。
- `formats/*.json`：可读的上报格式索引，覆盖事件载荷、Envelope item 类型与序列化边界，供查阅与后续实现参考，测试不依赖。

## formats 结构约定

每个文件对应一份 Envelope 的解码表示：

- `description` / `source` / 可选 `note`：说明、来源与改写说明。
- `envelope_header`：Envelope 头（首行 JSON）。
- `items[]`：每项 `header` 为 item 头，`payload` 为解码后的载荷；附件与回放录制等原始字节载荷用字符串或占位文本表示。

JSON 载荷已重新格式化，因此省略与格式化冲突的 `length` 头；附件、回放录制保留原始 `length`。线上 `length` 的用法见 `formats/envelope-framing.json`。

## 文件索引

| 文件                              | 内容                                                       | 来源                                                          |
| --------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------- |
| `event-error-chain.json`          | 链式异常 + 源码上下文 + 面包屑 + 标签/用户（Node SDK）     | `node-sdk-chained-error.envelope`                             |
| `envelope-multi-item.json`        | attachment + session + event 多 item（浏览器 SDK）         | `browser-sdk-multi-item.envelope`                             |
| `event-error-browser.json`        | 浏览器 JS 异常：帧级 vars/data、面包屑、os/browser 上下文  | `sentry:data/samples/javascript.json`                         |
| `event-error-python.json`         | Python 未处理异常：mechanism、tags、breadcrumbs、extra     | `sentry:data/samples/python-modern.json`                      |
| `event-error-threads.json`        | exception + threads 双堆栈接口                             | `sentry:data/samples/exception-with-stack-trace-and-crashed-thread-with-stack-trace.json` |
| `event-csp.json`                  | CSP 安全事件：csp 接口 + request + 旧版 logentry           | `sentry:data/samples/csp.json`                                |
| `event-message.json`              | 无异常的消息事件（message 接口）                           | develop.sentry.dev Event Payloads: Message                    |
| `transaction-with-spans.json`     | transaction：spans、measurements、contexts.trace、request  | `sentry:data/samples/transaction-slow-db-query.json`          |
| `session-update.json`             | `session` item：单会话状态更新                             | develop.sentry.dev Sessions                                   |
| `sessions-aggregates.json`        | `sessions` item：会话聚合桶                                | develop.sentry.dev Sessions                                   |
| `client-report.json`              | `client_report` item：丢弃统计，多个 item 同信封           | develop.sentry.dev Client Reports                             |
| `check-in.json`                   | `check_in` item：Cron 监控心跳                             | develop.sentry.dev Check-Ins                                  |
| `user-report.json`                | `user_report` item（已废弃）                               | develop.sentry.dev User Reports                               |
| `feedback.json`                   | `feedback` item + 截图/日志附件                            | develop.sentry.dev Feedback                                   |
| `replay.json`                     | `replay_event` + `replay_recording`（必须成对）            | develop.sentry.dev Replay                                     |
| `profile-v1.json`                 | `profile` item（已废弃，需与 transaction 同信封）          | develop.sentry.dev Profiles                                   |
| `profile-chunk-v2.json`           | `profile_chunk` item：V2 分片                              | develop.sentry.dev Profiles                                   |
| `span-v2.json`                    | `span` item：span-first 流式上报，含 DSC 与 attributes     | develop.sentry.dev Spans                                      |
| `log-v2.json`                     | `log` item：Sentry Logs，六个级别与 attributes             | develop.sentry.dev Logs                                       |
| `otel-log.json`                   | `otel_log` item：OpenTelemetry 日志模型                    | develop.sentry.dev Logs                                       |
| `trace-metric-v2.json`            | `trace_metric` item：counter/gauge/distribution            | develop.sentry.dev Metrics                                    |
| `envelope-framing.json`           | 序列化边界：header-only、显式/隐式 length、空附件、空头   | develop.sentry.dev Envelopes                                  |

文档来源统一为 `https://develop.sentry.dev/sdk/...` 对应页面；参考源码为本地 `D:\Code\source\sentry\src\sentry\data\samples`。
