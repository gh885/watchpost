# api

读接口：

- `GET /api/:projectId/issues?status=&limit=`：Issue 列表，按最后出现时间倒序
- `PATCH /api/:projectId/issues/:issueId`，体 `{"status":"resolved"}`：改状态
- `GET /api/:projectId/events?limit=`：最近事件
- `GET /health`：探活

环境变量：

- `DATABASE_URL`：必填，与 relay 共用一个库。
- `PORT`：监听端口，默认 `4401`。
- `LOG_LEVEL`：默认 `Info`。

事件列表的标题与位置在响应里派生；Issue 上的标题是首次出现时落库的。没有分页、鉴权。
