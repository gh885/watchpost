# packages/grouping

把归一后的事件算成 Issue 的身份，只依赖 `interfaces`。

纯函数，零 `effect` 依赖。规则：SDK 的 `fingerprint` 优先；否则 `type` + 占位符化的 `value` + 最多 3 个 `in_app` 帧；没有异常时用消息模板；都没有记 `<unlabeled>`。

- 取 `values` 最后一条（最外层），与 `eventtypes` 一致。
- 帧从最内层往前取 `in_app` 的，一个都没有就取最后 3 帧。规则变更会让新旧数据按不同规则分组，存量 Issue 需要重算。
- 占位符化（数字、UUID、URL、引号字符串、长 hex）只影响分组，不改事件本身；改数据属于 `ingest`。
- 存的是组件 JSON 数组而不是 hash：能直接看出两个事件为什么合并，也不用引 crypto。组件各自截断到 200，`fingerprint` 列用 `text`。
