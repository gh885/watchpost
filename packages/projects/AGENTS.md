# projects

- 不实现 Sentry `secret_key` 与私有 DSN；轮换无原地改 key，停用最后一个 key 不做保护。
- 项目 ID 保持整数以兼容 Sentry SDK DSN；`project_teams.team_id` 无跨包外键，入口必须用 `MembershipStore.organizationTeams` 校验组织归属。
- 修改 `project_root` 必须走领域入口以递增 `configRevision`，手写 SQL 会让任务快照失真。
