# Source Maps 与符号化

压缩栈帧只有 `index-8f3c1a.js:1:48213`，读不出源码位置。符号化把帧还原成 `src/cart/checkout.ts:87:13` 与函数名，并带出源码上下文。首期只按 debug id 匹配，不做 release + url 兜底。

## 决策与边界

- **时机**：worker 在归一化之后、归组与入库之前符号化，结果写进事件本身；解压在事务外。归组读还原后的位置，已存在的 Issue 不因改造重新分组。`raw` 保留原文，后传产物重放留到后续批量任务，不做读时懒算。
- **原始帧**：符号化改写 `stacktrace` 时把符号化前的帧留在 `raw_stacktrace`，控制台据此切换「还原后 / 压缩后」。
- **两包**：`packages/symbolication` 是无 IO 的纯函数（帧、`modules`、取 bundle 端口 → 还原帧与诊断码），用 `@jridgewell/trace-mapping`；`packages/artifacts` 负责 zip/manifest 解析、校验、索引、Postgres 适配、保留与续期、进程内 archive 缓存。
- **只按 debug id**：用帧的 `debug_meta.images[].debug_id` 定位 bundle，bundle 内按 manifest 的 `headers.debug-id` 找 `minified_source`/`source_map`/`source`；`version`/`dist` 只记录不查找。
- **列号**：SDK 的 `colno` 1 起，sourcemap 0 起，查询减 1、写回加 1。
- **匹配顺序**：`abs_path` 优先，否则 `filename` 与 `code_file` 全等比较；所以符号化必须在归一化改写路径（`project_root`）之前。
- **源码上下文**：优先 `sourcesContent`，缺失时读 bundle 里 `type: source` 条目，两者都无时帧仍还原并记 `source_missing`。
- **诊断码闭集**：`frame_without_debug_id`、`bundle_missing`、`sourcemap_missing`、`sourcemap_invalid`、`position_not_found`、`source_missing`，写入 `raw.errors`；控制台翻成文案并链到上传页。
- **存储与保留**：单库 Postgres 存 `artifact_blobs`（sha1 去重）、`artifact_bundles`、`artifact_bundle_files`、`artifact_bundle_projects`；bundle 保留 90 天，符号化命中后续期 `expires_at`，worker pruner 清理过期 bundle 与小时级 chunk；单 bundle 与每组织总量上限走配置，超限 4xx。

## 与 Sentry 的差异

Sentry 在 `tasks/store.py` 的 `symbolicate_event` 调 Rust symbolicator，Sentry 侧暴露 `/artifact-lookup` 下载地址并合并帧与 `errors`；保留期 90 天并在命中时续期（`debug_files/artifact_bundles.py`）。我们不做独立 symbolicator 服务，bundle 由 worker 经端口直接读取；不建 url/release 索引，也不做 `ProjectArtifactBundle` 的完整多项目共享语义。

上传协议兼容两个 `sentry` 版本（Rust `sentry-cli` 与 Node 版 `sentry`）：

1. `GET /api/0/organizations/{org}/chunk-upload/` 取参数；`accept` 无 `artifact_bundles_v2` 时 CLI 走老式 release files。
2. `POST` 同一端点传 multipart chunk，part 名 `file`，文件名是内容 sha1。
3. `POST .../artifactbundle/assemble/` 提交 `{version?, dist?, projects, checksum, chunks}`，返回 `{state, missingChunks, detail}`；`created` 即成功，CLI 不轮询到 `ok`；`ok` 只在重复提交时出现。

bundle zip 只读 `manifest.json`：`files[path] = { url, type, headers: { "debug-id": ... } }`。小文件单 chunk 时 CLI 不先取 `GET chunk-upload` 参数；大产物的分片与 `compression: ["gzip"]` 细节尚未验证。

## 协议事实

`@sentry/core` 的 `prepareEvent` 先按 filename 查 `_sentryDebugIds` 写 `frame.debug_id`，再由 `applyDebugMeta` 搬到 `event.debug_meta.images` 并删掉 `frame.debug_id`。`code_file` 取 `abs_path`（有则优先）否则 `filename`；id 是带连字符的小写 uuid，多文件时每帧各自 id。

构建插件与 CLI 可能重复注入：插件注入 `_sentryDebugIds` 片段，CLI 再注入运行时片段与 `//# debugId=` 并写进 manifest。SDK 后者覆盖前者，事件带插件 id 而 manifest 是 CLI id，符号化必然失败，诊断必须报出这种不匹配而不是笼统说没上传。

## 已知缺口

- 大产物的分片、并发、`compression: ["gzip"]` 下 `Content-Encoding` 与 part 名关系，以及 assemble 轮询节奏未验证。
- 经典 Rust `sentry-cli` 与 Node 版 `sentry` 在相对 url、`accept` 判定上的差异未逐项验证。
- 浏览器事件的 `code_file` 形态（绝对 URL 或路径）随部署与 `RewriteFrames` 变化；`type: source` 条目的出现条件未确认。
- 后传产物的重放补救未实现。
