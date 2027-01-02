# 监控

Crons 对照 Sentry `src/sentry/monitors/`，Uptime 对照 Sentry `src/sentry/uptime/`；均以单 Postgres + `apps/worker` 实现，省略外部多区域拨测器、Kafka/Snuba/Redis、自动发现与 RDAP。

两类监控不耦合至 `issues` 或 `alert_rules`（仅复用 `@watchpost/alerts` 的通知渠道与投递状态原语）；静音开关只抑制 `monitor_notifications` 投递，不阻断状态流转。原始 check-in 配置属于入站事实词汇，见 [events.md](events.md#入站事实与检测证据)。

## Cron 签到与时钟

参考 Sentry `src/sentry/monitors/consumers/monitor_consumer.py`、`validators.py` 与 `logic/monitor_environment.py`。同步 Ping 与队列签到没有共同的 Kafka 顺序；显式 GUID 先按项目与 GUID 加事务锁，再锁定监控。配置变更、签到和时钟扫描以监控行为互斥边界，扫描跳过在写的监控。已结束或归属不符的签到不创建环境、不写 SDK 配置；SDK 配置仅接受比当前版本更新的接收时间。监控和环境独立静音，不复制开关。

修改计划、时区或重新启用时从变更时刻重排已有环境；只改容差不移动预期时间。运行上限从签到首次开始计算，变更时同步重算在途超时点。历史清理不删除进行中的签到，超时耗时不计扫描延迟。

- `sweepMissed` 须以 `getPrevSchedule` 前推下一次预期时间，防时钟漂移或容差重叠；终态签到禁止重复覆写。

## Uptime 拨测

参考 Sentry `src/sentry/uptime/consumers/results_consumer.py` 对过时结果的判定。单库不引入多区域结果排序与补点队列，以数据库时钟和每次领取的唯一令牌判定所有权；修改监控使在途拨测作废。只有持有有效租约的拨测可以写入检查、变更事故与生成通知。

队列领取、租约与坏行隔离的共用规则见 [ingest.md](ingest.md)。
