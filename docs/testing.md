# 测试策略

以不变量与真实依赖验证为主，少写 Mock 隔离单测：静态检查与 PostgreSQL 约束拦结构错误，测试补运行时语义，E2E 只兜关键闭环。

## 编写约定

- 测试同时是行为说明：按业务场景组织，用例名直接说出规则，用具体输入和期望值断言；不用压缩汇总表或抽象遍历隐藏关键信息。
- 夹具只隐藏正交基础设施（进程、数据库克隆、清表、传输鉴权），不隐藏被测行为、断言与领域规则；夹具名说明副作用，用例体保留具体输入与期望值。
- 从规格与不变量断言，中文描述；纯逻辑优先 PBT（`it.prop` / `it.effect.prop`），PBT 兜底不变量，行为边界保留少量手写场景样例。
- 时序用 `TestClock`，数据库提交窗口通过 SQL 移出 `occurred_at`。
- 时间驱动状态机用确定性模拟：`@watchpost/testing/simulation` 提供固定种子 PRNG、虚拟时钟与事件轨迹，失败信息带 seed 与完整轨迹可复现；单场景覆盖多 seed，只编排纯逻辑与虚拟时间，不替代真实数据库约束测试。
- 冻结语料（`tests/fixtures/`）变动须独立评审；协议 Schema 直接复用 `@watchpost/contract` 或领域包。

## 运行前提与非常驻门禁

- 首次跑 browser / E2E 前执行 `vpx playwright install chromium --only-shell`。
- 集成测试经 `globalSetup` 维护 `watchpost_test_template` 并为每套件克隆隔离临时库，绝不碰开发库。
- 非常驻门禁：`vp run mutation`（范围受 `.fallowrc.json` 的 `mutation.include` 约束，按 `--time-budget` 截断）、`vp run mutation:changed`（只变异相对基准变更的代码）、`vp run fuzz`（CI 定时驱动，缺陷固化回单测）；常驻门禁与命令见 `vite.config.ts` 与 `package.json`。
- `fallow mutation` 只驱动 Vitest `unit` 项目；Playwright `tests/e2e/*.spec.ts` 会报 `test-files-not-discovered` 非致命提示，不影响退出码与得分。
