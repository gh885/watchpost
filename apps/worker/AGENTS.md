# worker

`consumer.ts` 管领取、并发、超时、失败归类与编排；单次 delivery 预算、退避、终态与租约结算由 `delivery-lifecycle.ts` 的纯 XState 状态机驱动（与 `delivery-consumer.ts` 共用）；跨领域事务留在 `event-manager.ts`（按事件类型分派至 `transaction-ingest.ts` / `error-ingest.ts`）。重试策略是运行时策略（`RETRYABLE`），未知错误折 `Defect` 不重试；次数耗尽走 `exhaust` 只改 `failed`、保留最后错误。

`IngestQueue.complete`/`fail` 须在 `Database.transaction` 内调用以与业务写入同事务；`complete` 返回 `false`（租约失效）时回滚并返回 `lease_lost`。`event-manager.ts` 按 `event.type` 分流：`transaction` 同事务写 `spans`、正文、Release 并运行性能问题检测（命中写性能 Issue 与 `issue_occurrences`），重复返回 `duplicate`。`pruner.ts` 以同一 cutoff 分批清理事件、正文、span、`issue_occurrences`、`ingest_outcomes`、`event_counted`、`notification_outbox`、`alert_hits` 与无引用产物 blob，并在同事务循环清理过期 Release 及其 `group_releases`。

`action-consumer.ts` 与 `alert-consumer.ts` 以独立游标消费 `issue_action_log`，按数据库时钟 `COMMIT_WINDOW_SECONDS` 窗口防漏读，消费必须幂等。`delivery-consumer.ts` 共用 `runOutboxConsumer` 消费 `notification_outbox` 与 `monitor_notifications` 按动作类型分派投递：Webhook 默认经 `webhook-http.ts` 校验公网 IP/DNS 并禁用重定向（防 SSRF，本地联调可设 `WORKER_ALLOW_PRIVATE_WEBHOOKS=true`），4xx（429 除外）终态；邮件经 `email-sender.ts`（基于 `nodemailer` 连接池）走 SMTP（未配 `SMTP_HOST` 返回 `smtp_unconfigured` 终态，5xx 终态，4xx 与传输异常重试）；其余按 `2^attempts` 退避至 `WORKER_DELIVERY_MAX_ATTEMPTS`；通知体入队时已渲染，不重查库。`cron-clock.ts` 每 30 秒扫描 Cron 漏签与运行超时并推进故障状态机；`uptime-checker.ts` 每 5 秒以 `FOR UPDATE SKIP LOCKED` 租约领取到期 Uptime 监控并发起 SSRF 安全 HTTP/HTTPS 探测（遵循 `WORKER_ALLOW_PRIVATE_WEBHOOKS`、支持逐跳安全重定向与 64 KB 响应正文断言），随后同事务记录结果、更新故障与写入 `monitor_notifications`。

`health.ts` 暴露 `GET /health` 与 `GET /ready`（数据库探活，默认 `WORKER_HEALTH_PORT=4402`）；`polling.ts` 在进程关闭时立即唤醒空闲轮询并停止领取新任务，等待在途单条任务结算（上限 10s）后退出，避免留下僵尸租约。
