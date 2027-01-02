# relay

- 上报协议契约与 RFC 9457 problem 留在应用内，不进 `@watchpost/failure` 或 `@watchpost/contract`，也不挂 `/docs`（SDK 端点无 TS 消费方）。
- 仅同步 HTTP Ping 端点 `/crons/:slug/checkin` 直调 `CronMonitorStore`。
- 协议、过滤、用量与入站队列约束见 `docs/protocol.md`、`docs/filtering.md`、`docs/quota.md` 与 `docs/domains/ingest.md`。
