# symbolication

纯函数把压缩帧还原成原始位置，不碰存储与网络；bundle 由调用方通过 `BundleLookup` 提供。替换成外部服务时只换这一层。

列号约定：SDK 的 `colno` 与 V8 一致是 1 起，sourcemap 的列是 0 起，所以查询时减 1、写回时加 1。实测依据见 [docs/source-maps.md](../../docs/source-maps.md)。

匹配顺序固定为 `abs_path` 优先、否则 `filename` 与 `debug_meta.images[].code_file` 全等比较。因此符号化必须发生在归一化改写路径之前，否则 `project_root` 会先改掉路径，`code_file` 再也对不上。

诊断码是闭集（`SYMBOLICATION_ISSUE_VALUES`），不要用自由文本替代：`frame_without_debug_id`、`bundle_missing`、`sourcemap_missing`、`sourcemap_invalid`、`position_not_found`、`source_missing`。前者区分「事件里没有 id」与「有 id 但对不上产物」，是排查重复注入的唯一线索。

源码上下文优先取 `sourcesContent`，缺失时才读 bundle 里 `type: source` 的条目；两者都没有时帧仍然还原，只记 `source_missing`。
