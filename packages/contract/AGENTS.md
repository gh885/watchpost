# contract

- 授权中间件自选 Bearer 或会话 cookie，禁止声明多套 `HttpApiSecurity`（避免 fallback 把已认证的 403 覆盖为 401）。
- 错误 `type` 为客户端判别依据，不加 `code` 扩展；`title` 保持稳定英文摘要，中文文案只写 `detail`；扩展字段必须可公开，禁止泄露驱动或异常原文。
- 仅定义协议专属 problem 与 API 独有组合形状，实体 Schema 直接转发领域包根入口，不维护错误映射表。
