# runtime

`./provider` 的 `configProviderLayer` 组合环境变量（优先）、根目录 `.env` 与 `<NAME>_FILE` 文件来源；`./runtime` 的 `launch` 负责加载配置并启动服务；`./reporting` 提供问题错误上报；根入口导出跨应用共享的部署配置描述。根目录 `drizzle.config.ts` 是同步求值的例外。规则见 [AGENTS.md](AGENTS.md)。
