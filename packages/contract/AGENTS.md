# contract

HTTP 契约只描述形状与错误，不实现授权与存储，不依赖 `apps`，也不依赖领域存储实现。

实体与投影 Schema 只有一份，归各领域包根入口，契约直接引用并转发，handler 原样返回领域值，不逐字段映射。契约只从根入口取词汇，不从 `./service`、`./db`、`./db/schema` 取运行时实现——这些子路径会把 Drizzle、better-auth 等拉进浏览器依赖图。

契约自己只定义 API 独有的形状：请求参数、查询串、payload、组合响应（如 `canWrite`、`nextCursor`）。`config` 组无需授权，只暴露可以给匿名访问者看的内容；`projects` 组按 `organizationId` 在 handler 内授权，不挂依赖 `:projectId` 的中间件。

授权中间件自行选择 Bearer token 或会话 cookie，不声明多套 `HttpApiSecurity`，避免 fallback 把已认证后的 403 覆盖为 401。

错误响应的 `type` 是客户端判别依据，不加 `code` 扩展（失败类的 `code` 只用于进程内与持久化判定）；`title` 是稳定英文摘要，实例文案用 `detail` 覆盖，面向用户的中文不落在 `title` 上。problem 的扩展字段必须可公开，禁止放驱动或异常原文。

通用失败类归 `@watchpost/failure`（带 problem 声明），契约只定义协议专属 problem（解帧、版本、体积、配额），不维护种类→problem 的映射表。
