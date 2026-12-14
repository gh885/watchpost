# testing

仅供各包与 `tests/` 的 `devDependencies` 使用，生产代码禁止依赖。

## 真实数据库隔离

- 集成测试直连本地 PostgreSQL，不 Mock 数据库与 Drizzle。
- 建库与删库强制校验 `watchpost_test_` 前缀；非 CI 且未指定 `TEST_DATABASE_URL` 时只允许本机实例。绝不触碰开发库。
- 克隆重试等待用真实计时，不用 `Effect.sleep`：`clock: "test"` 下会挂在虚拟时间上。

## 语料

- `fixtures.ts` 只读取 `tests/fixtures/` 的冻结语料，不掺杂构造逻辑；样本改动单独评审，不随实现顺手修改。
