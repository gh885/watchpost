# events

只放事件词汇与纯逻辑：归一化、描述、归组；不依赖存储包、不持有事务。`ProjectEvent` 同时带 `raw`（SDK 原始报文）与 `event`（typed 投影）：`raw` 是真相，未声明字段留在 `raw`；`event` 服务归组、描述与索引。归一化覆盖 `raw` 对应键，`contexts`/`user` 按子键合并，不重建整个对象。

落库正文版本写在 `raw.version`（`RAW_EVENT_VERSION`）：只追加可选字段并在读取处给默认值，不改已存字段含义，旧正文缺 `version` 按初始版本。`GROUPING_STRATEGY` 即归组配置版本，改规则必须换新值，否则 `group_hashes` 被错误复用。

transaction 与 error 共用 `EventSchema` 但语义不同：transaction 带 `transaction`、`start_timestamp`、`spans`（根 span 之外子 span 列表，缺合法 16 位十六进制 `span_id` 的项丢弃）与 `measurements`；`contexts.trace` 额外保留 `parent_span_id`、`op`、`status`。错误事件的 `spans` 不进 trace；事务原始 `spans` 留在 `raw`，不重建成投影；`start_timestamp`/`timestamp` 同受 future clamp，结束不早于开始；未列字段仍在 `raw`。

事件模型不加入 Issue 状态、归组结果或处理标记；`project_id` 放 `ProjectEvent` 包装。纯函数的时间、随机数与配置由调用方传入；跨领域写入由 worker 的 `EventManager` 持有。
