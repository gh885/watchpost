# artifacts

- 只按 debug id 建索引，不做 url/release 兜底（`release`/`dist` 仅记录）。
- `assemble` 返回 `created` 即视为成功（CLI 不轮询 `ok`，仅重复 checksum 返回 `ok`）；无 debug id 的 bundle 照收（`has_debug_ids = false`）以免未配 `inject` 的 CLI 上传全败。
