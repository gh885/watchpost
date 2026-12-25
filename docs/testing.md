# 测试策略

以不变量与真实依赖验证为主，少写 Mock 隔离单测：静态检查与 PostgreSQL 约束拦结构错误，测试补运行时语义，E2E 只兜关键闭环。不主动新增测试，只在重构破坏既有测试时修复。

## 编写约定

- 从规格与不变量断言，中文描述；纯逻辑优先 PBT（`it.prop` / `it.effect.prop`）。
- 时序用 `TestClock`，数据库提交窗口通过 SQL 移出 `occurred_at`。
- 冻结语料（`tests/fixtures/`）变动须独立评审；协议 Schema 直接复用 `@watchpost/contract` 或领域包。

## 运行前提与非常驻门禁

- 首次跑 browser / E2E 前需执行 `vpx playwright install chromium --only-shell`。
- 集成测试经 `globalSetup` 维护 `watchpost_test_template` 并为每套件克隆隔离临时库，绝不碰开发库。
- 非常驻门禁：`vpx fallow mutation`（大重构或收尾前手动跑）、`vp run fuzz`（CI 定时驱动，缺陷固化回单测）；其余常驻门禁与命令见 `vite.config.ts` 与 `package.json`。
