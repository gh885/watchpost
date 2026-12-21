# 测试策略

以不变量与真实依赖验证为主，少写 Mock 隔离单测：静态底座（`vp check`、`drizzle-kit check`、`fallow`、`x18n`、PostgreSQL 约束）已拦截类型与结构错误，自动化测试补运行时语义；E2E 只兜关键用户闭环。不主动新增测试，只在重构时修改失败的测试。

## 目录结构

| 路径                                                                               | 职责                                                       | Vitest Project |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------- |
| `packages/*/test/**/*.test.ts`、`apps/*/test/**/*.test.ts`                         | 纯逻辑性质测试（PBT）、语料回归、应用内无库逻辑            | `unit`         |
| `apps/console/test/**/*.browser.test.tsx`                                          | 控制台组件级真实浏览器布局与交互测试                       | `browser`      |
| `packages/*/test/**/*.integration.test.ts`、`apps/*/test/**/*.integration.test.ts` | 单包 / 单应用真实 PostgreSQL 与 `TestClock` 集成测试       | `integration`  |
| `tests/integration/**/*.test.ts`                                                   | 跨应用（`relay` → `worker` → `api`）真实 PostgreSQL 闭环   | `integration`  |
| `tests/shared/`                                                                    | 跨应用测试栈与协议辅助                                     | 共享源码       |
| `tests/e2e/**/*.spec.ts`                                                           | Playwright 浏览器关键路径冒烟（真实 Chromium + `console`） | Playwright     |
| `tests/fuzz/`                                                                      | V8 覆盖率引导模糊测试引擎与不可信输入靶点                  | 独立 CLI       |
| `tests/fixtures/`                                                                  | 冻结语料（SDK envelope、sourcemap zip、脱敏样本）          | 数据文件       |
| `packages/testing/`                                                                | 无应用依赖的测试基础设施（仅 devDependencies）             | 基础设施       |

## 运行命令

```bash
vp run test              # 全量 unit + browser + integration（需 PostgreSQL 与 Chromium）
vp run test:unit         # 仅纯逻辑与 PBT
vp run test:browser      # 仅控制台组件级 Vitest 浏览器测试（需 Chromium）
vp run test:integration  # 仅真实 PostgreSQL 集成测试
vp run test:e2e          # Playwright 冒烟（需 PostgreSQL 与 Chromium）
vp run coverage          # 行覆盖报告，只作定点审计参考
vp run fallow:check      # dead-code、dupes、health、architecture、flags
vp run fallow:audit      # 只检查相对基准分支的变更文件
vp run spec:check        # TLA+ 并发协议模型检验（specs/，由 tla-ts 执行）
vp run fuzz:smoke        # 快速模糊测试（全靶点种子回放 + 2 秒覆盖率变异）
vp run fuzz              # 全量覆盖率引导模糊测试（每靶点 15 秒，另支持 fuzz:artifacts / fuzz:symbolication / fuzz:scrub / fuzz:relay）
```

首次运行 browser / E2E 前执行 `vpx playwright install chromium --only-shell`。本地数据库来自 `compose.yaml` 与 `.env`；CI 用 PostgreSQL 容器与 `TEST_DATABASE_URL`。`integration` 的 `globalSetup` 按 `drizzle/` 哈希维护 `watchpost_test_template`，每个套件通过 `withTestPostgresLayer` 克隆 `watchpost_test_<hex>`，默认真实时钟，每用例前清空业务表，退出后删除临时库，绝不触碰开发库；需要虚拟时钟时传 `{ clock: "test" }`。

## 编写约定

- **不 Mock 数据库**：事务、约束、租约、时间边界与游标分页一律连真实 PostgreSQL。
- **从规格与不变量出发**：依据 `docs/`、包内 `AGENTS.md`、`@watchpost/contract` 与参考实现定义断言，不从实现反推。
- **纯逻辑优先 PBT 与数据驱动**：用 `@effect/vitest` 的 `it.effect.prop`；协议与脱敏边界沉淀到 `tests/fixtures/`。
- **时序用 `TestClock`**：退避重试、租约超时、5 秒回归宽限用 `effect/testing` 驱动，不依赖真实 sleep；事实流提交窗口按数据库时钟验证，用 SQL 把 `occurred_at` 移出窗口。
- **冻结语料独立评审**：样本冻结后不随功能顺手修改期望值。
- **中文描述**：套件名、用例名与自定义断言信息用中文。
- **辅助代码分层**：可复用辅助放 `@watchpost/testing` 的 `postgres`/`fixtures`/`http`/`effect` 子路径；依赖 apps 的跨应用栈与协议客户端放 `tests/shared/`，复用生产装配层；Playwright fixture 放 `tests/e2e/fixtures.ts`。
- **协议 Schema 复用**：优先复用 `@watchpost/contract` 或领域包，不在测试里手写平行副本。
- **单向依赖**：`issues` 测试不反向依赖 `eventstore`，按最小表投影由迁移与生产装配层兜住一致性。

## Fallow 与定点审计

- 常驻门禁 `vp run fallow:check` 覆盖未使用代码/依赖/私有类型泄漏、重复代码（基线 `fallow-baselines/dupes.json`，清理后用 `vpx fallow baselines prune` 收紧）、健康分 ≥ 85、循环与跨区边界、特性开关扫描；PR CI 另跑 `fallow audit` 与 `fallow security --gate new`。
- 变异测试：每期收尾或大重构前用 `vpx fallow mutation --plan` 看计划，再跑 `vpx fallow mutation`（执行测试，需本地 PostgreSQL，不进 `ready`）。
- 安全候选：`vpx fallow security` 人工核实；CI 的 PR job 用 `--gate new --changed-since <base>` 只拦新增。
- 形式化（TLA+ / `tla-ts`）：规约位于 `specs/`，只建模租约队列（`ingest_inbox` / `notification_outbox`）生命周期与清理、事实流写入与 `COMMIT_WINDOW_SECONDS` 游标两个并发协议，经 `vp run spec:check` 进 `ci:lint`，不进常规 CRUD。
- 模糊测试（`tests/fuzz/`）：基于 Node 22 原生 V8 `Profiler.takePreciseCoverage` 与 `worker_threads` 硬超时看门狗，面向 `artifacts-zip`、`symbolication`、`scrub`、`relay-envelope` 四个不可信输入边界，自动最小化崩溃/ReDoS 样本落盘至 `test-results/fuzz/` 并提供 `--repro` 回放；不进 `ready`，由手动命令与 `.github/workflows/fuzz.yml` 定时驱动，抓到的真实缺陷固化回对应包单测。
