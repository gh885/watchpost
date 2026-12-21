# identity

better-auth 经 `better-auth-effect` 复用 postgres 连接，HTTP 入口挂在 api 的 `/api/auth/*`。环境变量见根 `.env.example`，条目与参数以命令 `--help` 为准。

- token 明文只在签发时输出一次，库里存摘要；未指定有效期时不过期，scope 每次请求与用户当前角色取交集。
- 用户 token 支持全部 scope，可用 `--projects` 限定项目；组织 token 只能只读。
- OAuth 须同时配置 client ID 与 secret，secret 支持 `_FILE`。

密码重置邮件未接入：api 只记录脱敏后的请求日志（不输出明文 token）；生产环境可通过 `AUTH_ALLOW_SIGNUP=false` 关闭自助注册。
