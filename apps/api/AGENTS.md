# api

- handler 的项目与操作者只取授权上下文，不信任客户端自报身份；读取与写操作分别校验 scope，状态修改与审计必须同事务。
- handler 原样返回领域 Schema 值、直接 `yield*` 失败类，不另建响应投影层或 code→HTTP 状态映射。
- 授权中间件必须先认证凭据再解析目标资源，避免匿名枚举；Cookie 鉴权的写请求须走 CSRF 校验；组织级读模型自算可读项目集合，不复用绑定 `:projectId` 的中间件，组织级与项目级不共用 handler。
- 需要上下文服务的层在构造时取 `Effect.context()`，不从 `main.ts` 手工透传 `Context`。
