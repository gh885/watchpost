# worker

独立消费 ingest inbox。Effect scoped fibers 管理生命周期，Schedule 驱动轮询；中断后未确认任务在租约到期时重领。

| 环境变量                         | 默认值                   |
| -------------------------------- | ------------------------ |
| DATABASE_URL                     | 必填                     |
| WORKER_CONCURRENCY               | 4                        |
| WORKER_LEASE_SECONDS             | 60 秒，处理在 80% 时超时 |
| WORKER_MAX_ATTEMPTS              | 8                        |
| WORKER_POLL_MILLISECONDS         | 250                      |
| WORKER_RETRY_BACKOFF_CAP_SECONDS | 300                      |
| LOG_LEVEL                        | Info                     |

数值配置必须为正整数。瞬时错误指数延迟重试，间隔上限由 `WORKER_RETRY_BACKOFF_CAP_SECONDS` 决定；损坏数据、缺陷或次数耗尽进入 failed。失败状态写入失败时保留租约供恢复，消费循环自身的缺陷不停止后续轮询。

Effect 指标 `ingest.processing.outcomes` 记录处理结果，导出需部署时装配。
