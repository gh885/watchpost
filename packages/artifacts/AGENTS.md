# artifacts

服务端接收 `sentry-cli` 产物包，完整背景见 [docs/source-maps.md](../../docs/source-maps.md)。只按 debug id 匹配：从 bundle 清单的 `headers.debug-id` 建索引，不建 url/release 索引，`release`/`dist` 只记录。

上传端点五状态：`not_found`（缺 chunk，附列表）、`created`（本次成功）、`ok`（同 checksum 已存在）、`assembling`（同步组装不产生）、`error`；`created` 即成功，CLI 不轮询到 `ok`。chunk 按 `(organization_id, sha1)` 去重，组装后删除；未消费或超时 chunk 由 `ArtifactStore.prune` 按小时级保留期清理，与 bundle 天级保留期分开。

bundle 以 zip 原样存 `artifact_blobs`（按 sha1 去重），只在组装校验与符号化时按条目解压。无 debug id 的 bundle 照收，`has_debug_ids` 为 false 且永不匹配——控制台显示「不会被符号化」，上传时不拒绝，否则未配 `inject` 的 CLI 会全部失败。
