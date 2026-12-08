# events

只放事件词汇与纯逻辑：归一化、描述、归组。不依赖存储包，不持有事务。

事件模型不加入 Issue 状态、归组结果或处理标记。`project_id` 是路由归属，放在 `ProjectEvent` 包装中，不混入事件本体。

纯函数的时间、随机数和配置由调用方传入；需要 `Clock` / `Random` 的编排属于 worker。

跨领域写入（事件、Issue、inbox 完成）由 worker 的 `EventManager` 持有，不回到这里。
