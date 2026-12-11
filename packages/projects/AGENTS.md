# projects

采集 key 仅授权上报，API token 归 identity。

跨包不建外键，写入方负责校验归属。`project_teams.team_id` 没有外键，因此入口必须用 `MembershipStore.organizationTeams` 校验 team 属于该组织。

删除项目是软删：`enabled = false` 让采集 key 与 API 同时失效，数据留给后续清理。`(organization_id, slug)` 的唯一索引带 `where enabled`，所以删除后可以用同一个 slug 重建项目。

接收时固化配置快照，consumer 不以当前配置替换任务内容。修改 `project_root` 必须走领域入口以递增修订号；手写 SQL 会让快照失真，且订阅方无法察觉配置已变。

前端只引用 `@watchpost/projects/model`，根入口带存储实现不进浏览器包。
