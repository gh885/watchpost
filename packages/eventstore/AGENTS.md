# eventstore

- `event_node.data` 解码必须向后兼容（缺 `version` 或新字段按默认值读出，禁止把历史正文折成 `Corrupt`）；单事件正文缺失必须返回 `NotFound`，不降级为仅索引列。
- `prune` 必须同 cutoff 先删 `events` 再删 `event_node`，避免列表可见却打不开。
- 新增事件筛选必须进入 `EventFilters` 并由 `search-conditions.ts` 统一应用，避免 `list` 与 `selectIssueEvent` 漂移。
