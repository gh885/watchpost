# relay

Sentry SDK 上报入口：`POST /api/:projectId/envelope/`，探活端点：`GET /health`。

环境变量：

- `DATABASE_URL`：必填，PostgreSQL 连接串，缺了启动失败。
- `PORT`：监听端口，默认 `4400`。
- `PROJECT_ROOT`：可选，栈帧绝对路径按它裁剪成相对路径；不配就保留原样。
- `MAX_BODY_BYTES`：请求体上限（解压后同样生效），按 `ByteSize` 语法，默认 `1 MiB`，例如 `2 KiB`。
- `EVENT_QUEUE_CAPACITY`：`EventStream` 内存队列容量，默认 `1024`，写满时上报请求阻塞。
- `LOG_LEVEL`：`All`、`Fatal`、`Error`、`Warn`、`Info`、`Debug`、`Trace`、`None`，默认 `Info`。

状态：读取鉴权字段并检查协议版本，解帧并映射事件后写入 `EventStream`；consumer 归一化后算 fingerprint，在一个事务里记 Issue 与落 `events`（同一 `event_id` 重复上报时整笔回滚，不重复计数）。key 与项目归属校验及限流尚未实现。
