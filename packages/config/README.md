# config

应用共享的环境配置字段。每个应用用自己的 `Config.all` 组合，不在此定义应用专属项。

secret 优先读 `<NAME>_FILE`，否则读同名环境变量，均保持 `Redacted`；适用于数据库、认证与 OAuth 密钥。文件读取依赖 `FileSystem`，Node 应用需提供 `NodeFileSystem.layer`。
