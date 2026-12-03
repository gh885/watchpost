# interfaces

共享字段必须有明确消费者，禁止加入 Issue 状态、归组结果或处理标记。project_id 是路由归属，放在 ProjectEvent 包装中，不混入事件本体。

失败码是跨包唯一词汇表：新增只在 `failure.ts` 加并同时决定 transience；包内子集必须用 `satisfies ReadonlyArray<FailureCode>` 绑定主表，不新增局部词汇。

`Duplicate` 是处理结果，用独立错误类型表达，不进失败码。游标 ID 是行 ID（`RowId`），不复用 `IssueId`/`EventId`。
