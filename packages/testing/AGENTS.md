# testing

- 克隆重试等待必须用真实计时，禁止 `Effect.sleep`（`clock: "test"` 下会挂死在虚拟时间）。
- `fixtures.ts` 只读 `tests/fixtures/` 冻结语料，不掺杂构造逻辑。
