# api

handler 的项目与操作者取授权上下文，不信任客户端自报身份；读取和状态修改分别校验 scope。health 与公开配置不要求授权。

状态修改与审计记录同事务。HTTP 状态与文案只在响应边界，生命周期规则属于 issues。

端点与错误定义在 `@watchpost/contract`，应用只提供 handler 与授权实现，不复制契约。handler 原样返回领域 Schema 值，Schema 与契约同源，不做逐字段映射。

失败经 `asProblems` 转换，不在 handler 手写 code→状态映射；分页默认值取 `PageSize` 服务，上限归契约。
