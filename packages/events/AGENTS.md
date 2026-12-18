# events

只放事件词汇与纯逻辑：归一化、描述、归组。不依赖存储包，不持有事务。

`ProjectEvent` 同时携带 `raw`（SDK 原始报文）与 `event`（typed 投影）：`raw` 是真相，`event` 只服务归组、描述与索引。未声明的 SDK 字段留在 `raw` 里，不因为模型没有就丢掉。

归一化覆盖 `raw` 的对应键，不重建整个对象；`contexts`、`user` 这类容器按子键合并，否则会抹掉 SDK 带来的其它上下文。

落库正文的存储版本写在 `raw.version`（`RAW_EVENT_VERSION`），只追加可选字段并在读取处给默认值，不改已存字段含义；旧正文缺 `version` 按初始版本解释。`GROUPING_STRATEGY` 的值就是归组配置版本，改归组规则必须换新值，否则已存 `group_hashes` 会被新规则错误复用。

事件模型不加入 Issue 状态、归组结果或处理标记。`project_id` 是路由归属，放在 `ProjectEvent` 包装中，不混入事件本体。纯函数的时间、随机数与配置由调用方传入；跨领域写入由 worker 的 `EventManager` 持有，不回到这里。
