# api

查询与 Issue 状态 API，`/api/auth/*` 由 better-auth 处理，`/docs` 是 Swagger。端点、参数与错误形状由 `@watchpost/contract` 定义，本文只记读代码不容易看出的事。

启动需要仓库 `.env` 里的 `DATABASE_URL`、`AUTH_SECRET`，以及 WSL 里 `docker compose up -d postgres`；`GET /health`、`GET /api/config`、`/docs` 公开。

链路追踪默认关闭：设置 `OTEL_EXPORTER_OTLP_ENDPOINT` 且 `OTEL_TRACES_EXPORTER=otlp` 后按 OTLP/HTTP JSON 导出，采样与批量参数用标准 `OTEL_*`。

认证配置、token 签发与密码重置见 [identity](../../packages/identity/README.md)。
