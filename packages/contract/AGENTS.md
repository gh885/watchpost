# contract

HTTP 契约只描述形状与错误，不实现授权与存储，不依赖 `apps`，也不依赖领域存储投影。

对外响应 Schema 由契约自持有，handler 负责领域模型到契约模型的映射。契约只从 `@watchpost/{projects,issues}/model`、`@watchpost/events/interfaces` 取规范 ID 与枚举词汇，不从领域根入口或 `postgres/` 取运行时实现。

契约在浏览器执行：只允许从 `@watchpost/identity/provider` 之类无服务端依赖的子路径取词汇，禁止从领域根入口引入 Drizzle、better-auth 等运行时。

`config` 组是无需授权的公开配置，只暴露可以给匿名访问者看的内容。

授权中间件自行选择 Bearer token 或会话 cookie，不声明多套 `HttpApiSecurity`，避免 fallback 将已认证后的 403 覆盖为 401。

错误响应的 `type` 是客户端判别依据，不额外加 `code` 扩展；`detail` 集中在 problem 模块，实例文案可在边界覆盖。`context` 必须可公开，禁止放驱动或异常原文。

新增失败码须同时补全 problem 与默认文案映射。`asProblems` 在失败码联合上做类型级映射，需要一次类型断言；这是该模块唯一允许断言的位置。
