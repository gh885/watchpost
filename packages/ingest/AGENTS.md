# ingest

- `EventManager` 承载跨领域事件与事务写入管线（符号化 → 归一化 → 归组/性能检测 → 同事务落盘），供 `worker` 与 `tools/demo` 共用。
- 符号化不做独立服务、不做 release + url 兜底、后传产物不做读时懒算；匹配帧路径时 `debug_meta` 的 `code_file` 必须用与帧相同的 `normalizeFramePath` 规则（含 `projectRoot` 剥离），否则入口归一化后 `code_file` 失配；`EventManager` 进程内按 `(projectId, debugId)` 缓存已解析 sourcemap 与短 TTL 负缓存（`bundle_missing` 10s）。
- 归一化在 relay 入队前完成，`EventManager.save` 在符号化后再归一化一次（幂等）以同步符号化帧与 `raw`。
- sourcemap 列号：SDK 从 1 起、sourcemap 从 0 起，查询减 1、写回加 1。
- `IngestQueue.complete` 返回 `false`（租约失效）时必须回滚业务写入并返回 `lease_lost`。
