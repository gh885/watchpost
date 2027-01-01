# relay

- 上报协议契约与 RFC 9457 problem 留在应用内，不进 `@watchpost/failure` 或 `@watchpost/contract`，也不挂 `/docs`（SDK 端点无 TS 消费方）。
- 入站顺序、过滤、队列与缓存/刷盘不变量见 `docs/protocol.md`；仅同步 HTTP Ping 端点 `/crons/:slug/checkin` 直调 `CronMonitorStore`。
- `src/filter` 为纯函数入站过滤引擎（来源白名单、线性双指针 glob、IP/CIDR 与内置/自定义规则），禁止动态 `new RegExp`，避免用户输入触发 ReDoS；过滤依赖 `node:net`，不进 `@watchpost/events` 根出口。
