# projects

采集 key 仅授权上报，API token 归 identity。

跨包不建外键，写入方负责校验归属。

接收时固化配置快照，consumer 不以当前配置替换任务内容。修改 `project_root` 必须走领域入口以递增修订号；手写 SQL 会让快照失真，且订阅方无法察觉配置已变。

前端只引用 `@watchpost/projects/model`，根入口带存储实现不进浏览器包。
