# config

密钥始终以 `Redacted` 传递，只在实际建立连接处取值。

运行时 secret 读取不直接使用 `node:fs`，依赖 `FileSystem` 服务，保持可替换与可测试；drizzle-kit 配置同步求值无法提供该服务，是 `tooling.ts` 使用 `node:fs` 的唯一例外，运行时代码不得使用 tooling。

secret 文件读取失败按缺陷处理，错误通道只保留 `ConfigError`，避免调用方要区分配置缺失与文件系统故障。
