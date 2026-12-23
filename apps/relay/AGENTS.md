# relay

- 上报协议契约与 RFC 9457 problem 留在应用内，不进 `@watchpost/failure` 或 `@watchpost/contract`，也不挂 `/docs`（SDK 端点无 TS 消费方）。
- 协议语义与配额不变量见 `docs/protocol.md`。
- 事件在写 `ingest_inbox` 前完成归一化、脱敏与 `ProjectEventSchema` 校验，队列只承载已定型事件；符号化与落库仍在 worker。
