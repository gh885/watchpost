# contract

HTTP 契约只描述形状与错误，不实现授权与存储，不依赖 `apps`，也不依赖领域存储实现。

实体与投影 Schema 只有一份，归各领域的 `model` 子路径，契约直接引用并转发，handler 原样返回领域值，不逐字段映射。契约只从这些子路径取词汇，不从领域根入口或 `postgres/` 取运行时实现。

契约自己只定义 API 独有的形状：请求参数、查询串、payload、组合响应（如 `canWrite`、`nextCursor`）。

契约在浏览器执行：只允许从 `@watchpost/identity/provider` 之类无服务端依赖的子路径取词汇，禁止从领域根入口引入 Drizzle、better-auth 等运行时。

`config` 组是无需授权的公开配置，只暴露可以给匿名访问者看的内容。

`projects` 组按 `organizationId` 在 handler 内授权，不挂依赖 `:projectId` 的 `Authorization` 中间件。

授权中间件自行选择 Bearer token 或会话 cookie，不声明多套 `HttpApiSecurity`，避免 fallback 将已认证后的 403 覆盖为 401。

错误响应的 `type` 是客户端判别依据，不额外加 `code` 扩展（失败类的 `code` 只用于进程内与持久化判定，不进响应）；`title` 是稳定英文摘要，实例文案用 `detail` 覆盖，面向用户的中文不落在 `title` 上。problem 的扩展字段必须可公开，禁止放驱动或异常原文。

通用失败类归 `@watchpost/model`（带 problem 声明），契约只定义协议专属 problem（解帧、版本、体积、配额），不再维护种类→problem 的映射表。
