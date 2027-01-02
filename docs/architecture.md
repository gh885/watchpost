# 架构

只写跨包结构不变量与依赖方向；领域语义、并发协议与 Sentry 对照见[文档索引](README.md)中的领域文档。

## 跨包不变量

- **包形态**：领域包统一两个出口：根入口（`src/index.ts`，浏览器安全的纯 Schema / Brand ID / 纯函数，不得引入 `node:` 内建或存储，浏览器与契约只许用它）与 `./db`（`src/db.ts`，Drizzle 表 + 服务 + 仅 Node 可用的函数与运维查询）。包内按聚合分目录，单聚合包以包根为聚合：`model.ts` 是纯领域定义，`schema.ts` 是 Drizzle 表，二者互不依赖也不依赖服务文件；一个 `Context.Service` 一个文件，文件名为类名的 kebab-case，Layer 以 `static readonly layer` 挂在类上且只做声明与接线，SQL 与逻辑按能力拆文件并由 `lint/watchpost.ts` 机审。无存储的纯词汇包（`wire`、`events`、`envelope`、`search`）只保留根入口且须浏览器安全；依赖 `node:` 内建的入站过滤引擎归 `relay`，不入词汇包。
- **跨领域数据访问**：跨包不建数据库外键，归属校验由调用方显式保证；跨域查询与清理经所有者包导出函数，不直接导入他域表（`issues` 例外，直接使用 `eventstore` 的真实 `events` 表，`eventstore` 不反向依赖 `issues`）。
- **共享标识与游标**：跨领域共享的实体标识（`ProjectId`、`OrganizationId`、`TeamId`、`IssueId` 与 slug 规则）归 `wire`，单领域实体标识归所属领域包；游标是不透明字符串，字段只增不改，改变语义必须换编码；游标内部 `RowId` 仅限 `wire` 包使用。
- **依赖方向**：严格单向无环（`.fallowrc.json` 与 `vite.config.ts` 机审）：`apps/*` 零互引；`apps/console` 仅依赖 `@watchpost/contract`；跨领域写入管线收口在 `@watchpost/ingest`；搜索语法引擎收口在 `@watchpost/search`。
- **时间与并发**：时间范围统一半开区间 `[start, end)`；并发不变量由数据库约束与行锁承载；Schema 只做边界解码；迁移统一收在根 `drizzle/`。
- **可观测命名**：span 命名与函数名一致（`<域>.<动作>`），路径标识用 `Effect.annotateCurrentSpan`，不另起 `Effect.withSpan`。
