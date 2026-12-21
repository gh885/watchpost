# Source Maps 与符号化

按 debug id 还原压缩栈帧与源码上下文，不做 release + url 兜底，不做独立 symbolicator 服务。

## 决策与边界

- **时机**：worker 在归一化改写 `project_root` 之前符号化（解压在事务外），结果写进事件、`raw_stacktrace` 保留压缩帧、`raw` 保留原文；后传产物不做读时懒算。
- **分层**：`packages/symbolication` 纯函数（`@jridgewell/trace-mapping`）；`packages/artifacts` 负责 zip/manifest 解析、索引、Postgres 存储（`artifact_blobs` 按 sha1 去重）、90 天保留与命中续期、进程内缓存。
- **匹配与列号**：按帧 `debug_meta.images[].debug_id` 定位 bundle 及 manifest `headers.debug-id`（`version`/`dist` 只记录）；`abs_path` 优先否则 `filename` 与 `code_file` 全等匹配；列号 SDK 1 起、sourcemap 0 起，查询减 1 写回加 1。
- **上下文与诊断**：优先 `sourcesContent`，缺失读 bundle `type: source`；诊断码闭集写 `raw.errors`（含构建插件与 CLI 重复注入导致 debug id 不匹配的提示）。

## 已知缺口

- 大产物分片并发、`compression: ["gzip"]` 及 Rust `sentry-cli` 与 Node 版 `sentry` 差异未逐项验证。
- 后传产物的重放补救未实现。
