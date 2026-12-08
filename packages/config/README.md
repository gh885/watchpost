# config

secret 优先读 `<NAME>_FILE`，否则读同名环境变量，均保持 `Redacted`；文件读取依赖 `FileSystem`，Node 应用需提供 `NodeFileSystem.layer`。

`./tooling` 是同步入口，仅供 drizzle-kit 等同步求值、无法提供 Effect 服务的工具读取 `DATABASE_URL`：同样优先 `<NAME>_FILE`，缺失直接抛出、不提供默认口令。运行时代码必须使用 Effect 版 `secret`，不得使用 tooling。
