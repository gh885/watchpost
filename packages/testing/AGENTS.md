# testing

- 集成测试直连本地 PostgreSQL。
- 克隆重试等待用真实计时，不用 `Effect.sleep`（`clock: "test"` 下会挂虚拟时间）。
- `fixtures.ts` 只读 `tests/fixtures/` 的冻结语料，不掺杂构造逻辑；样本改动单独评审。
