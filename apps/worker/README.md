# worker

`vp run dev:worker` 启动，与 relay 共享 `.env`。消费三条队列（ingest、事实流、通知投递），部署需装配 Effect 指标导出。
