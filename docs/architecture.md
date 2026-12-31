# 架构

## 跨包不变量

- 领域包统一四个出口：根入口（`src/index.ts` 仅转发纯 Schema / Brand ID / 纯函数）、`./service`（`Context.Service`）、`./db`（Layer 与运维操作）、`./db/schema`（Drizzle 表）；多文件存储实现统一收在 `postgres/`（以 `layer.ts` 装配）；跨包不建数据库外键，跨包归属校验由调用方显式保证。
- 依赖严格单向无环（由 `.fallowrc.json` 与 `vite.config.ts` 机审）：`apps/*` 零互引；`apps/console` 仅依赖 `@watchpost/contract`；跨领域写入管线收口在 `@watchpost/ingest`；搜索语法引擎收口在 `@watchpost/search`。
- 时间范围过滤统一半开区间 `[start, end)`；并发不变量由数据库约束与行锁承载；Schema 只做边界解码；迁移统一收在根 `drizzle/`。
- 接收时间与项目配置快照在入口固化，重试不得以当前项目配置替换任务。
- 性能问题的检测证据与原始 check-in 配置属于入站事实词汇，不依附问题存储或监控归一化；共用模型不得导致检测、协议解析与领域存储互相依赖。原始 schedule unit 保持宽字符串，合法性与默认值由监控领域归一化。参考 Sentry `src/sentry/issues/issue_occurrence.py` 的发生记录与证据、`src/sentry/monitors/types.py` 的原始签到载荷；不沿用其 Django 实体、整数 GroupType 注册或 Kafka 传输模型。
- 外部通知一律经同事务 Outbox 发布，禁止在业务事务内发起外部 HTTP/SMTP。
- span 命名与函数名一致（`<域>.<动作>`），路径标识用 `Effect.annotateCurrentSpan`，不另起 `Effect.withSpan`。

## 活动流消费取舍

参考 Sentry `src/sentry/post_process_forwarder/post_process_forwarder.py` 的先处理后提交 offset；不沿用 Kafka 分区分配与 Arroyo，用 PostgreSQL 事务级 advisory lock 协调同名消费者。每批业务写入与游标同事务，空闲等待和日志/指标在提交后执行；同名消费者串行，不承诺增加 Worker 即提高该活动流吞吐。提交窗口假设仍须满足，消费者不得把外部 I/O 或无限批量引入持锁事务。

## 删除与审计

成功修改与审计同事务，审计失败必须回滚修改；授权与外部目标校验在事务前完成。无实际修改的结果不记审计，保持显式分支，不把“未找到”当成功修改。

删除操作用 PostgreSQL `DELETE … RETURNING` 返回实际删除的对象，审计与删除、关联清理同事务，不先读取全列表补审计信息。参考 Sentry `src/sentry/core/endpoints/project_key_details.py` 的对象审计与 `src/sentry/projects/services/project_key/impl.py` 的项目范围约束；不沿用其实例删除触发跨 silo Outbox 的机制，本项目用显式事务绑定清理。

## 控制台相对 Sentry 的取舍

沿用 Sentry 两层侧边栏，但路由去掉 org slug、项目用不可变 `projectId`；刻意偏差：无项目星标、右列用所属团队代替事件量、搜索本地过滤、通用设置显式保存（单值开关即时保存）。
