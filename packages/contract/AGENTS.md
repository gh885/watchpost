# contract

HTTP 契约只描述形状与错误，不实现授权与存储，不依赖 `apps`，也不依赖领域存储实现。

实体与投影 Schema 只有一份，放在 `@watchpost/{projects,issues,eventstore}/model` 与 `@watchpost/events/interfaces`，契约直接引用并转发，handler 原样返回领域值，不再逐字段映射。契约只从这些子路径取词汇，不从领域根入口或 `postgres/` 取运行时实现。

契约自己只定义 API 独有的形状：请求参数、查询串、payload、组合响应（如 `canWrite`、`nextCursor`）。

契约在浏览器执行：只允许从 `@watchpost/identity/provider` 之类无服务端依赖的子路径取词汇，禁止从领域根入口引入 Drizzle、better-auth 等运行时。

`config` 组是无需授权的公开配置，只暴露可以给匿名访问者看的内容。

`projects` 组按 `organizationId` 在 handler 内授权，不挂依赖 `:projectId` 的 `Authorization` 中间件。

授权中间件自行选择 Bearer token 或会话 cookie，不声明多套 `HttpApiSecurity`，避免 fallback 将已认证后的 403 覆盖为 401。

错误响应的 `type` 是客户端判别依据，不额外加 `code` 扩展；`detail` 集中在 problem 模块，实例文案可在边界覆盖。`context` 必须可公开，禁止放驱动或异常原文。

新增失败码须同时补全 problem 与默认文案映射。`asProblems` 在失败码联合上做类型级映射，需要一次类型断言；这是该模块唯一允许断言的位置。
