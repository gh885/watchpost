# envelope

- 协议容错与映射留在本包，归一化留给 relay 与 ingest（共享 `@watchpost/events` 的 `normalize`）；解析失败只返回 code/offset，用户文案留在 relay。
- 载荷 schema 从 `EventSchema.fields` 派生（默认非法即丢，需严格或改名才显式覆盖）；解帧保持字节级操作，不用 Schema。
