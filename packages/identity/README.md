# identity

用户、会话、组织、团队、角色与 API token。better-auth 通过 `better-auth-effect` 复用 postgres 连接，HTTP 入口挂在 api 服务的 `/api/auth/*`。

## 本地账号与 token

```bash
vp run identity#provision dev@example.com --organization demo-org --team demo-team
vp run identity#token ci --email dev@example.com --scopes event:read,event:write --projects 1
vp run identity#token deploy --organization demo-org --scopes event:read --expires-in-days 30
```

provision 创建账号、组织与团队，输出密码和 ID，重复创建失败。token 明文只显示一次，数据库只存摘要。用户 token 支持全部 scope，可通过 `--projects` 限定项目；组织 token 仅支持只读 scope。未指定有效期时不过期。

## 认证配置

| 环境变量                                              | 默认值或用途                                         |
| ----------------------------------------------------- | ---------------------------------------------------- |
| `AUTH_SECRET`                                         | 必填，支持 `AUTH_SECRET_FILE`                        |
| `AUTH_BASE_URL`                                       | `http://localhost:4401`，认证服务公开地址            |
| `AUTH_TRUSTED_ORIGINS`                                | 默认空，逗号分隔；本地设置为 `http://localhost:4600` |
| `AUTH_CONSOLE_URL`                                    | `http://localhost:4600`，密码重置落地地址            |
| `AUTH_GOOGLE_CLIENT_ID` / `AUTH_GOOGLE_CLIENT_SECRET` | Google OAuth 凭据                                    |
| `AUTH_GITHUB_CLIENT_ID` / `AUTH_GITHUB_CLIENT_SECRET` | GitHub OAuth 凭据                                    |

OAuth 须同时配置 client ID 与 secret；secret 支持 `_FILE`。回调地址为 `{AUTH_BASE_URL}/api/auth/callback/{provider}`，已启用名单由公开接口 `GET /api/config` 返回。

密码重置 token 有效期一小时，落地页为 `{AUTH_CONSOLE_URL}/reset-password?token=…`。邮件尚未接入，api 将重置链接写入服务日志。
