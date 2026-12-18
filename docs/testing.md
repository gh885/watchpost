# 测试策略

以不变量与真实依赖验证为主，少写 Mock 隔离单测：AI 补隔离单测会把实现的 bug 固化成断言，改代码时也容易顺手改测试修绿，行覆盖率高而变异得分低是常态。静态底座（`vp check`、`drizzle-kit check`、`fallow`、`x18n`、PostgreSQL 表约束）已经拦截类型与结构错误，自动化测试只补静态分析覆盖不到的运行时语义；E2E 只兜少数用户闭环，不测边界分支。不主动新增测试，只在重构时修改失败的测试。

## 目录结构

| 路径                                                                               | 职责                                                                 | Vitest Project |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------- |
| `packages/*/test/**/*.test.ts`、`apps/*/test/**/*.test.ts`                         | 纯逻辑性质测试（PBT）、语料回归、应用内无库逻辑                      | `unit`         |
| `packages/*/test/**/*.integration.test.ts`、`apps/*/test/**/*.integration.test.ts` | 单包 / 单应用真实 PostgreSQL 与 `TestClock` 集成测试                 | `integration`  |
| `tests/integration/**/*.test.ts`                                                   | 跨应用（`relay` → `worker` → `api`）真实 PostgreSQL 闭环测试         | `integration`  |
| `tests/shared/`                                                                    | 跨应用测试栈（relay/api/worker/租户）与跨应用协议辅助                | 共享源码       |
| `tests/e2e/**/*.spec.ts`                                                           | Playwright 浏览器关键路径冒烟（真实 Chromium + `console`）           | Playwright     |
| `tests/fixtures/`                                                                  | 冻结语料库（真实 SDK envelope、sourcemap zip、脱敏样本）             | 数据文件       |
| `packages/testing/`                                                                | 无应用依赖的测试基础设施（`@watchpost/testing`，仅 devDependencies） | 基础设施       |

## 运行命令

```bash
vp run test              # 全量 unit + integration（需本地 PostgreSQL 运行）
vp run test:unit         # 仅纯逻辑与 PBT，不依赖数据库
vp run test:integration  # 仅真实 PostgreSQL 集成测试
vp run test:e2e          # Playwright 浏览器关键路径冒烟（需本地 PostgreSQL 与 Chromium）
vp run coverage          # 行覆盖报告，只作定点审计参考，不作闸门
vp run fallow:check      # Fallow 门禁：dead-code（type-aware）、dupes、health、architecture、flags
vp run fallow:audit      # 只检查相对基准分支的变更文件
```

首次运行 `vp run test:e2e` 前执行 `vpx playwright install chromium --only-shell` 安装无头浏览器；CI 的 `e2e` job 与 `test` 并行执行。

本地数据库通过仓库 `compose.yaml` 与 `.env` 提供；CI 的 `test` job 起 PostgreSQL service 并用 `TEST_DATABASE_URL` 指向它。`integration` 项目的 `globalSetup` 按 `drizzle/` 迁移内容哈希维护 `watchpost_test_template`（无变更时直接复用）；每个测试套件通过 `withTestPostgres`（底层 `testPostgresLayer`）克隆独立库 `watchpost_test_<hex>`，默认使用真实时钟并在每个用例前自动清空 `public` 业务表，退出后强制删除临时库，绝不触碰开发库。需要确定性推进虚拟时钟时显式传 `{ clock: "test" }`。

## 编写约定

- **不 Mock 数据库**：涉及事务、约束、并发租约、时间边界与游标分页的测试一律连真实 PostgreSQL。
- **从规格与不变量出发**：依据 `docs/`、包内 `AGENTS.md`、`@watchpost/contract`、外部协议与参考实现定义断言，不从刚写完的实现反推；必要时用独立上下文做对抗性验证。
- **纯逻辑优先 PBT 与数据驱动**：使用 `@effect/vitest` 的 `it.effect.prop` 结合 `Schema` 生成边界样本；协议与脱敏边界优先沉淀到 `tests/fixtures/`。
- **时序用 `TestClock`**：退避重试、租约超时、5 秒回归宽限通过 `effect/testing` 的 `TestClock` 确定性驱动，不依赖真实 `sleep`；事实流提交窗口按数据库时钟验证，用 SQL 把 `occurred_at` 移到窗口外。
- **冻结语料独立评审**：`tests/fixtures/` 中的真实样本冻结后不随功能改动顺手修改期望值。
- **中文描述**：测试套件名、用例名与自定义断言信息统一使用中文。
- **辅助代码分层**：无应用依赖、可跨包复用的测试辅助放 `@watchpost/testing` 的 4 个职责子路径（`postgres`、`fixtures`、`http`、`effect`）；依赖 `apps` 的跨应用测试栈与协议客户端（envelope、artifact）放 `tests/shared/`，并直接复用 `api/layer`、`relay/layer`、`worker/layer` 的生产装配层；Playwright fixture 与页面动作放 `tests/e2e/fixtures.ts`。
- **协议 Schema 复用**：HTTP 响应与领域结构优先从 `@watchpost/contract` 或领域包复用，不在测试里手写平行副本。
- **跨包单向依赖边界**：`@watchpost/eventstore` 依赖 `@watchpost/issues`，因此 `packages/issues/test/issues.integration.test.ts` 不反向依赖 `@watchpost/eventstore`，而是按 `EventTable` 最小结构接口声明表投影，由真实 PostgreSQL 迁移表与生产装配层 `issueStoreLayer(events)` 共同兜住一致性。

## Fallow 静态检查与定点审计

- **常驻门禁**：`vp run fallow:check` 与 `.fallowrc.json`。覆盖未使用代码/依赖（`dead-code --type-aware`，含私有类型泄漏 `private-type-leaks`）、重复代码（`dupes`，已有重复记在 `fallow-baselines/dupes.json`，只拦新增；清理后用 `vpx fallow baselines prune` 收紧基线）、健康分下限 85（`health --score --min-score 85`）、循环与跨区边界（`architecture`：`apps` / `packages` / `tests` / `scripts`，包不能反向依赖应用）和特性开关扫描（`flags`）。PR 上 CI 另跑 `fallow audit` 与 `fallow security --gate new`，只拦本次变更引入的问题与安全候选。
- **变异测试**（Fallow `fallow mutation`）：每期收尾或大重构前，先用 `vpx fallow mutation --plan` 看计划，再运行 `vpx fallow mutation`（会执行测试，需本地 PostgreSQL；不进 `ready`），筛掉覆盖了但没真正断言的水测试。
- **安全候选**（Fallow `fallow security`）：`vpx fallow security` 列出 tainted-sink 等候选供人工核实；CI 的 PR job 用 `--gate new --changed-since <base>` 只拦本次变更新增或新变为可达的候选，存量不阻塞。
- **形式化**（Quint）：只建模最怕并发交错的两个协议——事实流写入与 `COMMIT_WINDOW_SECONDS` 游标（慢事务与并发提交下会不会永久漏读）、inbox 租约与去重窗口叠加保留期清理（清理与重复上报交错时违不违背不丢正文、不重复计数）。不进常规 CRUD，也不收容空洞规约。
