# api

HTTP 契约只描述形状与错误，不实现授权与存储。分组与中间件不依赖 `apps`，供控制台通过 `HttpApiClient` 复用。

`config` 组是无需授权的公开配置，只暴露可以给匿名访问者看的内容。

授权中间件自行选择 Bearer token 或会话 cookie，不声明多套 `HttpApiSecurity`，避免 fallback 将已认证后的 403 覆盖为 401。

错误响应是 RFC 9457：`type` 是客户端判别依据，不额外加 `code` 扩展；`detail` 集中在 problem 模块，实例文案可在边界覆盖。`context` 必须可公开，禁止放驱动或异常原文。

新增失败码须同时补全 problem 与默认文案映射。
