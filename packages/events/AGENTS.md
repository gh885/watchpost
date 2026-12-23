# events

- `raw` 是原文真相，`event` 是用于归组、描述与索引的 typed 投影；归一化按子键合并 `raw` 不重建对象，事件模型不混入 Issue 状态或处理标记。
- `raw.version`（`RAW_EVENT_VERSION`）只追加带默认值的可选字段，不改已存字段语义；改归组规则必须升级 `GROUPING_STRATEGY`，否则会错误复用历史 `group_hashes`。
- 脱敏规则对照 Sentry Relay `relay-pii/src/convert.rs`（`@common:filter`），刻意不脱敏 `debug_meta`、`User-Agent`、`message`、`exception.values[].value` 且默认保留邮箱与 IP，归组用未脱敏原文；规则留模块常量不配置化（改规则会改变已存数据语义）。
