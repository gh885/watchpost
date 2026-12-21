# 测试策略

以不变量与真实依赖验证为主，少写 Mock 隔离单测：静态底座（`vp check`、`drizzle-kit check`、`fallow`、`x18n`、PostgreSQL 约束）拦结构错误，自动化测试补运行时语义，E2E 只兜关键闭环。不主动新增测试，只在重构时修改失败的测试。

## 分层与命令

| 路径                                                    | 职责                                    | 命令                      |
| ------------------------------------------------------- | --------------------------------------- | ------------------------- |
| `packages/*/test/**/*.test.ts`、`apps/*/test/*.test.ts` | 纯逻辑 PBT 与语料回归                   | `vp run test:unit`        |
| `apps/console/test/**/*.browser.test.tsx`               | 控制台组件级真实浏览器测试              | `vp run test:browser`     |
| `**/*.integration.test.ts`、`tests/integration/`        | 单包与跨应用真实 PostgreSQL 闭环        | `vp run test:integration` |
| `tests/e2e/**/*.spec.ts`                                | Playwright 关键路径冒烟                 | `vp run test:e2e`         |
| `specs/*.tla`                                           | TLA+ 租约队列与事实流游标并发规约       | `vp run spec:check`       |
| `tests/fuzz/`                                           | V8 覆盖率引导模糊测试（4 个不可信边界） | `vp run fuzz:smoke`       |

全量测试 `vp run test`，静态审计 `vp run fallow:check` / `vp run fallow:audit`，覆盖率 `vp run coverage`。首次跑 browser/E2E 前执行 `vpx playwright install chromium --only-shell`。`integration` 经 `globalSetup` 维护 `watchpost_test_template`，每套件克隆隔离临时库（`withTestPostgresLayer`），绝不碰开发库。

## 编写约定

- 不 Mock 数据库；从规格与不变量断言，中文描述。
- 纯逻辑优先 PBT（`it.effect.prop`）；时序用 `TestClock`，数据库提交窗口通过 SQL 移出 `occurred_at`。
- 冻结语料（`tests/fixtures/`）独立评审；协议 Schema 直接复用 `@watchpost/contract` 或领域包。
- `issues` 测试不反向依赖 `eventstore`；可复用测试基础设施归 `@watchpost/testing`，跨应用栈归 `tests/shared/`。

## 门禁分工

- `ready` 与 CI 常驻：`fallow:check`、`spec:check`、`vp check`、`drizzle-kit check`、`x18n`、`stylelint`、unit 与 integration；PR 另跑 `fallow audit` 与 `fallow security --gate new`。
- 按需/定时：`vpx fallow mutation`（大重构或收尾前）、`vp run fuzz`（`.github/workflows/fuzz.yml` 定时驱动，缺陷固化回单测）。
