# relay

SDK 上报入口，接收协议见 [protocol.md](../../docs/protocol.md)。成功仅代表任务已持久接收，处理需独立启动 worker。

| 环境变量       | 默认值            |
| -------------- | ----------------- |
| DATABASE_URL   | 必填              |
| PORT           | 4400              |
| MAX_BODY_BYTES | 1 MiB，解压后上限 |
| LOG_LEVEL      | Info              |

项目与凭据创建见 [projects](../../packages/projects/README.md)。
