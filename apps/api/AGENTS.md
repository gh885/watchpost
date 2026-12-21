# api

handler 的项目与操作者取授权上下文，不信任客户端自报身份；读取与状态修改分别校验 scope，状态修改与审计同事务，HTTP 状态与文案只在响应边界。

端点与错误定义在 `@watchpost/contract`，应用只提供 handler 与授权。handler 原样返回领域 Schema 值，失败直接 `yield* new XxxError(...)`，由框架按端点 `error:` 序列化，不做 code→状态映射或投影层。handler 只拿 `@watchpost/failure` 的 9 个失败类：数据与解码故障在 `@watchpost/postgres` 折成 `UnavailableError`/`CorruptError`，租约丢失是队列方法的布尔返回值。分页默认值取 `PageSize` 服务，上限归契约。

凭据由 `HttpApiSecurity.bearer` 声明与解析，不手写头解析；无 Bearer 时回落会话 cookie。项目与组织中间件先认证凭据再解析目标资源，避免匿名枚举；Cookie 鉴权的写请求受 `Sec-Fetch-Site` 与 `Origin`/`Referer` CSRF 校验保护。团队访问判定只在 `auth/access.ts`，角色与 scope 目录由 `@watchpost/identity` 根入口统一导出。组织级读模型自己算可读项目集合，不复用绑定 `:projectId` 的中间件；组织级与项目级不共用 handler。

span 名与函数名一致（`<域>.<动作>`）；跨端点属性由授权中间件加，路径标识用 `Effect.annotateCurrentSpan`，不用 `Effect.withSpan` 另起一层。需要上下文服务的层在构造时取 `Effect.context()`，不从 `main.ts` 传 `Context`。
