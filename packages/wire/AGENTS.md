# wire

- 游标是不透明字符串，字段只增不改，改变语义必须换编码。
- 跨领域共享的实体标识（`ProjectId`、`OrganizationId`、`TeamId`、`IssueId` 与 slug 规则）归本包；仅单领域使用的实体 ID 归所属领域包；游标内部 `RowId` 仅限本包使用。
