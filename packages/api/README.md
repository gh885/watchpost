# api

`apps/api` 的 HTTP 契约：分组、端点、错误状态与授权中间件。只描述形状，不实现存储与授权逻辑。

错误响应统一为 RFC 9457 `application/problem+json`：`type` 是稳定标识（`https://watchpost.dev/problems/<slug>`），`status`/`title` 由 problem 类固定，`detail` 是中文文案，`context` 是可选结构化扩展。

应用通过 `asProblems` 将领域失败码映射为 problem；客户端可用 `HttpApiClient.make(api)` 复用契约。`apps/api` 在 `/docs` 提供 Swagger UI。
