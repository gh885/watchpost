# relay

- 上报协议契约与 RFC 9457 problem 留在应用内，不进 `@watchpost/failure` 或 `@watchpost/contract`，也不挂 `/docs`（SDK 端点无 TS 消费方）。
- 协议语义与配额不变量见 `docs/protocol.md`。
- 鉴权后先校验 `allowedDomains`（不匹配返回 403 记 `invalid`/`cors`）；事件在配额判定前依次完成基础时间/trace 校验与入站过滤（命中返回 200 记 `filtered`、不计配额不入队），再在入队前完成时钟漂移修正、UA/IP 补齐、`raw` 裁剪、归一化、脱敏与 `ProjectEventSchema` 校验，队列只承载已定型载荷；`error`/`transaction` 分别入 `ingest_error_inbox`/`ingest_transaction_inbox`，Envelope 内的 `attachment`/`feedback`/`check_in` 入 `ingest_item_inbox` 由 worker 异步落库；仅同步 HTTP Ping 端点 `/crons/:slug/checkin` 直调 `CronMonitorStore`。
- 生产入口对 `ProjectStore.authorize` 启用短 TTL 缓存（仅缓存成功结果，默认 5s），对 `OutcomeStore` 启用内存分钟桶批量刷盘（默认 1s，配额查询合并未落盘增量，优雅停机同步刷盘）。
