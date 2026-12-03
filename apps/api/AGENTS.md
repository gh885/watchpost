# api

handler 通过 CurrentProject 访问数据，操作者取 CurrentActor，不信任客户端自报身份。health 不要求授权。

状态修改与审计记录同事务。Schema 负责游标编解码；HTTP 状态与文案只在响应边界，生命周期规则属于 issues。

端点与错误定义在 `@watchpost/api`；应用只提供 handler 与授权实现，不复制契约。

失败经 `asProblems` 转换，不在 handler 手写 code→状态映射；分页默认值取 `PageSize` 服务，上限归契约。
