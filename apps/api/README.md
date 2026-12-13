# api

查询与 Issue 状态 API。`GET /health`、`GET /api/config` 和 `/docs` 公开，`/api/auth/*` 由 better-auth 处理。项目列表仅接受会话 cookie，校验指定组织成员资格，并按组织角色与项目团队过滤，禁用项目不返回。

端点、参数与错误形状由 `@watchpost/contract` 定义，见 `/docs`；README 只记读代码不容易看出的语义。

列表返回 issues/events 与可选 nextCursor；游标原样传回，start/end 为发生时间秒。Issue 的 search 对标题、ID 与位置做大小写不敏感的子串匹配，start 筛选最近出现时间。事件按接收时间、Issue 按最后出现时间倒序，同时间按 ID 排序；Issue 更新后可能跨页移动。

验收：`pnpm run dev` 需要仓库 `.env` 里的 `DATABASE_URL`、`AUTH_SECRET`，以及 WSL 里 `docker compose up -d postgres`。

链路追踪默认关闭。设置 `OTEL_EXPORTER_OTLP_ENDPOINT` 且 `OTEL_TRACES_EXPORTER=otlp` 后按 OTLP/HTTP JSON 导出，采样与批量参数用标准 `OTEL_*` 变量，不需要改代码。

认证配置、token 签发与密码重置见 [identity](../../packages/identity/README.md)。
