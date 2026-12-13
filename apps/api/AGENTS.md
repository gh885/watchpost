# api

handler 的项目与操作者取授权上下文，不信任客户端自报身份；读取和状态修改分别校验 scope。health 与公开配置不要求授权。

状态修改与审计记录同事务。HTTP 状态与文案只在响应边界，生命周期规则属于 issues。

端点与错误定义在 `@watchpost/contract`，应用只提供 handler 与授权实现，不复制契约。handler 原样返回领域 Schema 值，Schema 与契约同源，不做逐字段映射。

handler 直接 `yield* new XxxError(...)`，失败类自己带 problem 声明、已列在契约端点的 `error:` 上，框架负责序列化；不在 handler 做 code→状态映射，也不包投影层。handler 只允许拿到客户端可见种类：`SqlError` 在 `@watchpost/postgres` 的 `Database.transaction` 里折成 `UnavailableError`，`LeaseLostError` 只出现在 worker 面向的队列方法上。分页默认值取 `PageSize` 服务，上限归契约。

凭据由 `HttpApiSecurity.bearer` 声明与解析，`Authorization` 中间件不手写 `Authorization` 头解析；没有 Bearer 时回落会话 cookie。

组织级与项目级读模型不共用 handler：组织级端点自己算可读项目集合，不复用把项目 id 绑在路由参数上的 `Authorization` 中间件。契约只从领域包的 `*model` 子路径取词汇，包根会把 drizzle 拉进浏览器依赖图。

团队访问判定与权限映射只在 `auth/access.ts`，handler 不重复写 owner/manager 或 team 成员判断。

span 名与函数名一致（`<域>.<动作>`）；跨端点的属性（projectId、actor、scopes）由授权中间件加，端点自己的路径标识与关键参数用 `Effect.annotateCurrentSpan` 在 handler 里加，不用 `Effect.withSpan` 另起一层。需要上下文服务的层（`ErrorReporter`、密码重置通知）在自己构造时取 `Effect.context()`，不从 `main.ts` 传 `Context` 下来。
