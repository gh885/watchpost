# api

handler 的项目与操作者取授权上下文，不信任客户端自报身份；读取与状态修改分别校验 scope。状态修改与审计记录同事务，HTTP 状态与文案只在响应边界。

端点与错误定义在 `@watchpost/contract`，应用只提供 handler 与授权实现。handler 原样返回领域 Schema 值，不逐字段映射；失败直接 `yield* new XxxError(...)`，由框架按端点 `error:` 序列化，不做 code→状态映射，也不包投影层。

handler 只拿到 `@watchpost/failure` 的 9 个失败类：数据与解码故障已在 `@watchpost/postgres` 的 `atDatabase`/`atDecode` 与 `Database.transaction` 里折成 `UnavailableError`/`CorruptError`，租约丢失是队列方法的布尔返回值，不出现在 api。分页默认值取 `PageSize` 服务，上限归契约。

凭据由 `HttpApiSecurity.bearer` 声明与解析，`Authorization` 中间件不手写头解析；没有 Bearer 时回落会话 cookie。团队访问判定与权限映射只在 `auth/access.ts`，handler 不重复写 owner/manager 或 team 成员判断。

组织级与项目级读模型不共用 handler：组织级端点自己算可读项目集合，不复用把项目 id 绑在路由参数上的中间件。

span 名与函数名一致（`<域>.<动作>`）；跨端点属性（projectId、actor、scopes）由授权中间件加，端点自己的路径标识用 `Effect.annotateCurrentSpan` 在 handler 里加，不用 `Effect.withSpan` 另起一层。需要上下文服务的层（`ErrorReporter`、密码重置通知）在构造时自己取 `Effect.context()`，不从 `main.ts` 传 `Context` 下来。
