# ingest

- `EventManager` 承载跨领域事件与事务写入管线（符号化 → 归一化 → 归组/性能检测 → 同事务落盘），供 `worker` 与 `demo` 共用。
- 符号化不做独立服务、不做 release + url 兜底、后传产物不做读时懒算；必须在归一化改写 `project_root` 之前执行，否则 `code_file` 匹配失效。
- sourcemap 列号：SDK 从 1 起、sourcemap 从 0 起，查询减 1、写回加 1。
- `IngestQueue.complete` 返回 `false`（租约失效）时必须回滚业务写入并返回 `lease_lost`。
