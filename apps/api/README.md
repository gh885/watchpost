# api

查询与 Issue 状态 API，默认端口 4401；`/docs` 提供 Swagger UI。

`GET /health`、`GET /api/config` 和 `/docs` 公开，`/api/auth/*` 由 better-auth 处理。项目端点接受 identity 签发的 Bearer token 或会话 cookie；读取需 `event:read`，状态修改需 `event:write`。用户须属于项目组织及关联团队，owner/manager 可跨团队访问。

| 方法与路径                              | 用途                                                                |
| --------------------------------------- | ------------------------------------------------------------------- |
| `GET /api/config`                       | 已配置的 OAuth 提供商                                               |
| `GET /api/:projectId/issues`            | Issue 列表；status、limit、cursor                                   |
| `GET /api/:projectId/issues/:issueId`   | Issue 详情                                                          |
| `PATCH /api/:projectId/issues/:issueId` | 状态修改；`{"status":"resolved"}`，支持 unresolved/resolved/ignored |
| `GET /api/:projectId/events`            | 事件摘要；limit、cursor、issueId、environment、release、start、end  |
| `GET /api/:projectId/events/:eventId`   | 事件详情与处理依据                                                  |

列表返回 issues/events 与可选 nextCursor；游标原样传回，start/end 为发生时间秒。事件按接收时间、Issue 按最后出现时间倒序，同时间按 ID 排序；Issue 更新后可能跨页移动。

配置由根目录 `.env` 读取：`DATABASE_URL`、`AUTH_SECRET` 必填，`PORT` 默认 4401，`PAGE_SIZE` 默认 50、上限 200，`LOG_LEVEL` 默认 Info。认证配置、token 签发与密码重置见 [identity](../../packages/identity/README.md)，HTTP 契约与错误格式见 [api 包](../../packages/api/README.md)。
