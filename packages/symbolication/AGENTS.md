# symbolication

纯函数把压缩帧还原成原始位置，不碰存储与网络；bundle 由调用方经 `BundleLookup` 提供，替换成外部服务只换这一层。列号：SDK `colno` 1 起、sourcemap 0 起，查询减 1、写回加 1，依据见 [docs/source-maps.md](../../docs/source-maps.md)。

匹配顺序固定：`abs_path` 优先，否则 `filename` 与 `debug_meta.images[].code_file` 全等比较；因此符号化必须在归一化改写路径前，否则 `project_root` 会让 `code_file` 对不上。诊断码是闭集（`SYMBOLICATION_ISSUE_VALUES`）：`frame_without_debug_id`、`bundle_missing`、`sourcemap_missing`、`sourcemap_invalid`、`position_not_found`、`source_missing`；前者区分「无 id」与「有 id 但无产物」，是排查重复注入的线索。源码上下文优先 `sourcesContent`，缺失读 bundle 里 `type: source` 条目；两者都无时帧仍还原，只记 `source_missing`。
