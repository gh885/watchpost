# runtime

进程 bootstrap 与部署配置契约收在这里：跨应用共享的配置描述、配置来源包装、启动流程、可观测性（`LOG_FORMAT` 结构化日志、`Otlp.layerFromConfig` 与 `x-request-id` 贯通）以及问题错误上报。健康探针 handler 由 `./health` 统一提供，各应用只挂载健康组。密钥始终以 `Redacted` 传递，只在实际建立连接处取值。`<NAME>_FILE` 是来源规则，由 `./provider` 的 `configProviderLayer` 包装 `ConfigProvider` 实现，读文件走 `FileSystem`，失败作为 `SourceError` 进入 `ConfigError`。配置描述不依赖 `FileSystem`。根目录 `drizzle.config.ts` 同步求值，直接读 `node:fs` 是唯一例外。
