# relay

- 上报协议契约与 RFC 9457 problem 留在应用内，不进 `@watchpost/failure` 或 `@watchpost/contract`，也不挂 `/docs`（SDK 端点无 TS 消费方）。
- 入站顺序、过滤、队列与缓存/刷盘不变量见 `docs/protocol.md`；仅同步 HTTP Ping 端点 `/crons/:slug/checkin` 直调 `CronMonitorStore`。
