# api

除 `GET /health` 外均需项目管理 token：`Authorization: Bearer <token>`。

| 方法与路径                              | 用途                                                               |
| --------------------------------------- | ------------------------------------------------------------------ |
| `GET /api/:projectId/issues`            | Issue 列表；status、limit、cursor                                  |
| `GET /api/:projectId/issues/:issueId`   | Issue 详情                                                         |
| `PATCH /api/:projectId/issues/:issueId` | 体为 `{"status":"resolved"}`，支持 unresolved/resolved/ignored     |
| `GET /api/:projectId/events`            | 事件摘要；limit、cursor、issueId、environment、release、start、end |
| `GET /api/:projectId/events/:eventId`   | 事件详情与处理依据                                                 |

列表返回 issues/events 和可选 nextCursor。limit 默认取 `PAGE_SIZE`（默认 50）、上限 200；游标原样传回，start/end 为发生时间秒。事件按接收时间、Issue 按最后出现时间倒序，同时间按 ID 排序；Issue 更新时可跨页移动，不提供快照分页。

端点定义在 `packages/api`，运行中的服务在 `/docs` 提供 Swagger UI。

配置：DATABASE_URL 必填，PORT 默认 4401，LOG_LEVEL 默认 Info，PAGE_SIZE 为分页默认值（默认 50，上限由契约固定为 200）。
