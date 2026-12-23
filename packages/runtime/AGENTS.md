# runtime

- 密钥始终以 `Redacted` 传递，只在实际建立连接处取值。
- 配置描述不依赖 `FileSystem`；根目录 `drizzle.config.ts` 同步求值是唯一允许直读 `node:fs` 的例外。
