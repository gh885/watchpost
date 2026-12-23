# 架构

## 包边界

- `apps/worker` 持有事件编排（领取、退避、并发与跨领域事务 `event-manager.ts`）；`apps/ops` 只做 CLI 装配；`packages/testing` 仅限 `devDependencies`。
- `packages/events` 与 `packages/symbolication` 只放纯逻辑；`packages/failure` 持有 9 个客户端可见失败类；`packages/wire` 只共享双端线格式；`packages/contract` 只描述 HTTP 契约。
- 领域包（`eventstore`、`issues`、`identity`、`projects`、`inbox`、`alerts`、`artifacts`、`releases`、`traces`、`monitors`）各自持有模型与存储，统一四个出口：根入口（Schema/Brand ID/纯函数）、`./service`（`Context.Service`）、`./db`（Layer 与运维操作）、`./db/schema`（Drizzle 表）。依赖单向：模型 ← 服务 ← 表 ← 存储实现；浏览器与契约只引根入口。

## 错误与可观测性

客户端可见失败类即 RFC 9457 problem 声明，端点 `error:` 直接列出；中文文案写进 `detail`/`reason`；失败与折口细节见 `packages/failure`、`packages/postgres` 的 AGENTS。span 名等于函数名（`<域>.<动作>`）；`projectId`/`actor`/`scopes` 由授权中间件一次附加，路径标识在 handler 用 `annotateCurrentSpan`。api、relay 与 worker 统一经 `Otlp.layerFromConfig` 导出；入口中间件校验或生成 `x-request-id` 并写入响应头、日志与 span；`LOG_FORMAT=json` 切换结构化日志，`/ready` 检查数据库连通性。

## 授权

identity 只判会话与 token 有效性，资源可达性由 api 判定；Bearer 优先、无则回落会话 cookie；用户 token scope 与组织角色取交集，组织 token 只读；项目删除为软删，采集与 API 同时失效。细节见 `packages/identity`、`packages/projects`、`apps/api` 的 AGENTS。

## 控制台设置

沿用 Sentry 两层侧边栏（组织 / 项目 / 账户），路由去掉 org slug，项目用不可变 `projectId`；入口集中在 `apps/console/src/layout/nav.ts`。偏差：无项目星标、右列用所属团队代替事件量、搜索本地过滤、通用设置显式保存（单值开关点完即存）。

## 跨领域约定

- 接收时间与项目配置快照在入口固化，重试不替换；重复事件由业务事务回滚保不重复计数；`ingest_inbox` 去重窗口不长于事件保留期。
- 事件保留与正文、事实流、Trace 性能检测、告警与用量细则见各领域包 AGENTS；跨领域共同约束：时间过滤统一半开区间 `[start, end)`，迁移统一在根 `drizzle/`，并发不变量由数据库约束承载，Schema 只做边界解码，外部通知一律经事务 Outbox 发布。
