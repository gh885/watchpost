# monitors

- Crons 对照 Sentry `src/sentry/monitors/`，Uptime 对照 Sentry `src/sentry/uptime/`；均以单 Postgres + `apps/worker` 实现，省略外部多区域拨测器、Kafka/Snuba/Redis、自动发现与 RDAP。
- 两类监控不耦合至 `issues` 或 `alert_rules`（仅复用 `@watchpost/alerts` 的通知渠道与投递状态原语）；静音开关只抑制 `monitor_notifications` 投递，不阻断状态流转。
- Crons `sweepMissed` 须以 `getPrevSchedule` 前推下一次预期时间，防时钟漂移或容差重叠；终态签到禁止重复覆写。
