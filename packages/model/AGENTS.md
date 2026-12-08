# model

只放跨领域冻结词汇：行 ID、游标分页、搜索词法、失败码。没有存储、Effect 服务和业务规则。

实体 ID 归所属领域：`EventId` 在 events/interfaces，`IssueId` 在 issues/model，项目/组织/团队 ID 与 slug 在 projects/model。这里只保留游标用的 `RowId`。

失败码是跨包唯一词汇表：新增只在 `failure.ts` 加；包内子集必须用 `satisfies readonly FailureCode[]` 绑定主表，不新增局部词汇。transience 与重试退避属于消费方（worker），不在这里。

`Duplicate` 是处理结果，用独立错误类型表达，不进失败码。
