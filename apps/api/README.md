# api

读接口：`GET /api/:projectId/events?limit=` 返回最近事件，`GET /health` 探活。

环境变量：

- `DATABASE_URL`：必填，与 relay 共用一个库。
- `PORT`：监听端口，默认 `4401`。
- `LOG_LEVEL`：默认 `Info`。

状态：只有最近事件列表，标题与位置在响应里派生。没有分页、过滤、鉴权，也没有 Issue 概念。
