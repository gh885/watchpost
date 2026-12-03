# api

`apps/api` 的 HTTP 契约：分组、端点、错误状态与授权中间件。只描述形状，不实现存储与授权逻辑。

错误响应统一为 RFC 9457 `application/problem+json`：`type` 是稳定标识（`https://watchpost.dev/problems/<slug>`），`status`/`title` 由 problem 类固定，`detail` 是中文文案，`context` 是可选结构化扩展。

`PROBLEMS_BY_CODE` 把 interfaces 的失败码全量映射到 problem 类，新增失败码必须同时决定 problem 与文案；应用侧用 `asProblems` 完成转换。控制台用 `HttpApiClient.make(api)` 复用同一份定义；`apps/api` 用 `HttpApiSwagger.layer(api)` 在 `/docs` 输出 OpenAPI 文档。
