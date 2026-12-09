# events

只放事件词汇与纯逻辑：归一化、描述、归组。不依赖存储包，不持有事务。

`ProjectEvent` 同时携带 `raw`（SDK 原始报文）与 `event`（typed 投影）：`raw` 是真相，`event` 只服务归组、描述与索引。未声明的 SDK 字段留在 `raw` 里，不因为模型没有就丢掉。

归一化覆盖 `raw` 的对应键，不重建整个对象；`contexts`、`user` 这类容器按子键合并，不做整体替换，否则会抹掉 SDK 带来的其它上下文。

事件模型不加入 Issue 状态、归组结果或处理标记。`project_id` 是路由归属，放在 `ProjectEvent` 包装中，不混入事件本体。

纯函数的时间、随机数和配置由调用方传入；需要 `Clock` / `Random` 的编排属于 worker。

跨领域写入（事件、Issue、inbox 完成）由 worker 的 `EventManager` 持有，不回到这里。
