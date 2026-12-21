# artifacts

接收 `sentry-cli` 产物包（详见 [docs/source-maps.md](../../docs/source-maps.md)）。只按 debug id 建索引，不建 url/release 索引，`release`/`dist` 只记录。

上传五状态中 `created` 即成功，CLI 不轮询到 `ok`（仅重复 checksum 返回 `ok`）；chunk 按 `(organization_id, sha1)` 去重、组装后删除，未消费 chunk 按小时级保留期清理，与 bundle 90 天保留期分开。bundle zip 原样存 `artifact_blobs`（sha1 去重），无 debug id 的 bundle 照收（`has_debug_ids = false`）以免未配 `inject` 的 CLI 上传全败。
