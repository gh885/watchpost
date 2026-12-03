# config

应用共享的环境配置字段。每个应用用自己的 `Config.all` 组合，不在此定义应用专属项。

`databaseUrl` 优先读 `DATABASE_URL_FILE`（容器 secret 挂载），否则读 `DATABASE_URL`；两种来源都保持 `Redacted`。

文件读取走 `effect/FileSystem`，应用需提供 `NodeFileSystem.layer`；测试可注入内存实现。
