# 架构

## 跨包不变量

- 领域包统一四个出口：根入口（`src/index.ts` 仅转发纯 Schema / Brand ID / 纯函数）、`./service`（`Context.Service`）、`./db`（Layer 与运维操作）、`./db/schema`（Drizzle 表）；多文件存储实现统一收在 `postgres/`（以 `layer.ts` 装配）；跨包不建数据库外键，跨包归属校验由调用方显式保证。
- 依赖严格单向无环（由 `.fallowrc.json` 与 `vite.config.ts` 机审）：`apps/*` 零互引；`apps/console` 仅依赖 `@watchpost/contract`；跨领域写入管线收口在 `@watchpost/ingest`；搜索语法引擎收口在 `@watchpost/search`。
- 时间范围过滤统一半开区间 `[start, end)`；并发不变量由数据库约束与行锁承载；Schema 只做边界解码；迁移统一收在根 `drizzle/`。
- 接收时间与项目配置快照在入口固化，重试不得以当前项目配置替换任务。
- 外部通知一律经同事务 Outbox 发布，禁止在业务事务内发起外部 HTTP/SMTP。
- span 命名与函数名一致（`<域>.<动作>`），路径标识用 `Effect.annotateCurrentSpan`，不另起 `Effect.withSpan`。

## 控制台相对 Sentry 的取舍

沿用 Sentry 两层侧边栏，但路由去掉 org slug、项目用不可变 `projectId`；刻意偏差：无项目星标、右列用所属团队代替事件量、搜索本地过滤、通用设置显式保存（单值开关即时保存）。
