# identity

better-auth 通过 `better-auth-effect` 复用 postgres 连接，HTTP 入口挂在 api 服务的 `/api/auth/*`。环境变量见根目录 `.env.example`。

## 本地账号与 token

条目顺序与参数见根目录 README 的本地运行章节，命令自身 `--help` 为准。以下是不看凭据实现看不出的事实：

- token 明文只在签发时输出一次，库里只存摘要，泄露只能重签。
- 用户 token 支持全部 scope，可用 `--projects` 限定项目；组织 token 只能只读，用于跨项目读取。
- 未指定有效期时不过期；scope 与用户组织角色取交集，降权后旧 token 不会越权。

OAuth 须同时配置 client ID 与 secret，secret 支持 `_FILE`。已启用的提供商由公开接口 `GET /api/config` 返回，控制台据此决定按钮状态。

密码重置邮件尚未接入，api 将重置链接写入服务日志；上线邮件前不要把重置流程当完整闭环。
