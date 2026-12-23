# monitors

同时承载 Crons 与 Uptime 两类轻量监控，复用同一 `monitor_notifications` Outbox 投递 Webhook 与邮件（均不耦合至 `issues` 或 `alert_rules`，静音开关抑制投递但不阻断状态流转）。

## Crons

对照 Sentry `src/sentry/monitors/`（`models.py`、`schedule.py`、`validators.py`、`consumers/monitor_consumer.py`、`clock_tasks/check_missed.py`、`clock_tasks/check_timeout.py`、`logic/incidents.py`），以单 Postgres 实现。

- 调度求值使用 Effect 内置 `Cron` 与 `DateTime`（支持 5 段标准 crontab、`@hourly`/`@daily`/`@weekly`/`@monthly`/`@yearly` 别名、固定/日历 interval 与 IANA 时区），预期时间统一向下截断至整分钟；默认容差 `1m`、默认最大运行时间 `30m`、默认失败/恢复连续阈值 `1`。
- `recordCheckIn` 在数据库事务内锁定 `cron_monitor_environments` 行串行化同环境并发签到：支持 `monitor_config` 自动创建/更新（upsert）、`check_in_id` 全零/省略匹配最近一条 `in_progress`、以及 `in_progress` → `ok`/`error` 时长补算；终态签到（`ok`/`error`/`missed`/`timeout`）不接受重复覆写。
- 漏签（`sweepMissed`）与运行超时（`sweepTimeouts`）由 `apps/worker` 周期扫描，使用 `FOR UPDATE SKIP LOCKED` 避免多实例重复判错，并以 `getPrevSchedule` 前推下一次预期时间以防时钟漂移或容差重叠。
- 故障由 `cron_incidents` 承载，部分唯一索引保证同环境至多一条未关闭故障。

## Uptime

对照 Sentry `src/sentry/uptime/`（`models.py`、`types.py`、`endpoints/validators.py`、`grouptype.py`），省略多区域外部拨测器、Kafka/Snuba/Redis、自动发现与 RDAP，以单 Postgres + `apps/worker` 周期拨测实现。

- 支持周期 `60/300/600/1200/1800/3600s`、超时 `1000..60000ms`、7 种 HTTP 方法、自定义请求头/请求体（`GET`/`HEAD` 禁止请求体）、预期状态码（留空默认任意 `2xx`）、响应正文关键字断言（读取上限 `64 KB`）与安全重定向（上限 5 跳，跨源清除敏感头并逐跳校验 SSRF）；默认连续失败阈值 `3`、连续恢复阈值 `1`。
- `claimDue` 使用 `FOR UPDATE SKIP LOCKED` 领取到期监控并授予 `timeout_ms + 30s` 租约，避免多 Worker 重复探测；`recordCheckResult` 在事务内行锁串行化状态机并推进 `next_check_at`、维护 `uptime_incidents`（部分唯一索引保证单监控至多一条未关闭故障）并同事务写入 `monitor_notifications` Outbox。
- 规范 Schema、调度计算、请求校验与邮件模板在根入口；浏览器经 `@watchpost/contract` 读取，不直引本包。
