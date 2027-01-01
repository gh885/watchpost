# events

- `raw` 是原文真相，`event` 是用于归组、描述与索引的 typed 投影；归一化按子键合并 `raw` 不重建对象，事件模型不混入 Issue 状态或处理标记。
- `raw.version`（`RAW_EVENT_VERSION`）只追加带默认值的可选字段，不改已存字段语义；改归组规则必须升级 `GROUPING_STRATEGY`，否则会错误复用历史 `group_hashes`。
- 脱敏对照 Sentry Relay `relay-pii/src/convert.rs`（`@common:filter`）：刻意不脱敏 `debug_meta`、`User-Agent`、`message`、`exception.values[].value`，默认保留邮箱与 IP，归组用未脱敏原文；规则留模块常量不配置化（改规则会改变已存数据语义）。
- `normalize` 中 `raw` 裁剪在脱敏前按逻辑长度执行（`REDACTED_TEXT` 计 1 单位且整块不拆分），保证二次调用幂等且抗深层嵌套；`ingress` 上下文（时钟漂移与 IP/UA 推断）仅在 Relay 入站传入，worker 再归一化传 `Option.none()`。
- 根出口须浏览器安全，不引入 `node:` 内建；入站过滤引擎归 relay，不回流本包。
