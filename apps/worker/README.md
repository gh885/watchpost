# worker

`vp run dev:worker` 启动，与 relay 共享 `.env`。消费 ingest、事实流与通知投递队列，处理 error 与 transaction；部署需装配 Effect 指标导出。
