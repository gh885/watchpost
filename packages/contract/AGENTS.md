# contract

HTTP 契约只描述形状与错误，不实现授权与存储，不依赖 `apps` 或领域存储实现。实体与投影 Schema 只有一份，归各领域包根入口，契约直接引用转发，handler 原样返回领域值；契约只从根入口取词汇，避免把 Drizzle、better-auth 拉进浏览器依赖图。

契约只定义 API 独有形状：请求参数、查询串、payload、组合响应（`canWrite`、`nextCursor`）。`config` 组无需授权、只放匿名可见内容；`projects` 组按 `organizationId` 在 handler 内授权，不挂 `:projectId` 中间件。授权中间件自选 Bearer 或会话 cookie，不声明多套 `HttpApiSecurity`，避免 fallback 把已认证的 403 覆盖为 401。

错误响应的 `type` 是客户端判别依据，不加 `code` 扩展；`title` 是稳定英文摘要，实例文案用 `detail`，中文不落在 `title` 上；扩展字段必须可公开，禁止放驱动或异常原文。通用失败类归 `@watchpost/failure`，契约只定义协议专属 problem（解帧、版本、体积、配额），不维护映射表。
