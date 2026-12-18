# projects

采集 key 仅授权上报，API token 归 identity。key 的 DSN 由 `INGEST_URL` 拼出（`scheme://public_key@host/project_id`），即 Sentry 的 `dsn_public`；不实现 `secret_key` 与私有 DSN。轮换等于「建新 key + 停用或删除旧 key」，没有原地改 key；停用最后一个 key 等同停止上报，不做保护。

项目 ID 用整数以兼容 Sentry SDK 的 DSN 路径。跨包不建外键，写入方校验归属；`project_teams.team_id` 无外键，入口必须用 `MembershipStore.organizationTeams` 校验 team 属于该组织。项目至少属于一个 team。删除是软删：`enabled = false` 让采集 key 与 API 同时失效，数据留给清理；`(organization_id, slug)` 唯一索引带 `where enabled`，删除后可用同 slug 重建。

接收时固化配置快照，consumer 不以当前配置替换任务；修改 `project_root` 走领域入口以递增修订号，手写 SQL 会让快照失真。前端只引用根入口，`./service` 与 `./db` 不进浏览器包。
