# artifacts

服务端接收 `sentry-cli` 产物包的协议与存储。完整背景见 [docs/source-maps.md](../../docs/source-maps.md)。

只按 debug id 匹配：bundle 里的清单读出 `headers.debug-id` 建索引，不建 url 与 release 索引，`release`/`dist` 只记录不参与查找。

上传协议与 Sentry 一致，两个端点五个状态：`not_found`（缺 chunk，附列表）、`created`（本次组装成功）、`ok`（同 checksum 已存在）、`assembling`（本仓库同步组装，不产生）、`error`。`created` 就是成功，CLI 不会轮询到 `ok`。

chunk 按 `(organization_id, sha1)` 去重，组装后删除；组装不出来或超时的 chunk 由 `ArtifactStore.prune` 按小时级保留期清掉，与 bundle 的天级保留期分开。

bundle 内容以 zip 原样存在 `artifact_blobs`（按 sha1 去重），解压只在组装校验与后续符号化时按单个条目读取，不解整包。

没有 debug id 的 bundle 照收但 `has_debug_ids` 为 false，永远匹配不到——控制台要把它显示成「不会被符号化」，不要在上传时拒绝，否则 CLI 在没配 `inject` 的场合全部失败。
