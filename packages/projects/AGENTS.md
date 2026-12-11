# projects

采集 key 仅授权上报，API token 归 identity。

key 的 DSN 由 `INGEST_URL` 拼出（`scheme://public_key@host/project_id`），即 Sentry 的 `dsn_public`；不实现 `secret_key` 与私有 DSN，浏览器 SDK 只用公开 DSN。轮换等于「建新 key + 停用或删除旧 key」，没有原地改 key 的入口，与 Sentry 一致。

跨包不建外键，写入方负责校验归属。`project_teams.team_id` 没有外键，因此入口必须用 `MembershipStore.organizationTeams` 校验 team 属于该组织。

删除项目是软删：`enabled = false` 让采集 key 与 API 同时失效，数据留给后续清理。`(organization_id, slug)` 的唯一索引带 `where enabled`，所以删除后可以用同一个 slug 重建项目。

接收时固化配置快照，consumer 不以当前配置替换任务内容。修改 `project_root` 必须走领域入口以递增修订号；手写 SQL 会让快照失真，且订阅方无法察觉配置已变。

前端只引用 `@watchpost/projects/model`，根入口带存储实现不进浏览器包。
