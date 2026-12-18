# config

密钥始终以 `Redacted` 传递，只在实际建立连接处取值。运行时 secret 读取依赖 `FileSystem` 服务，不直接用 `node:fs`；drizzle-kit 同步求值无法提供服务，是 `tooling.ts` 用 `node:fs` 的唯一例外。secret 文件读取失败按缺陷处理，错误通道只保留 `ConfigError`。
