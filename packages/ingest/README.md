# ingest

`IngestQueue` 提供持久接收、租约、确认与失败调度；PostgreSQL Layer 从 `@watchpost/ingest/postgres` 导入。

`@watchpost/ingest/normalize` 导出纯归一化函数。任务保留接收时间和项目配置，当前没有自动清理或人工重放命令。
