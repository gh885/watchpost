# releases

Release 为组织级实体，`version` 同组织唯一；写入顺序照 Sentry `event_manager.py` 在事件同事务内完成，不改已有 `created_at`，计数在事务内累加不走缓存。版本校验照 Sentry `Release.is_valid_version`，非法仅跳过关联并记日志。

`environment` 用空串表示缺失（不存 NULL 防止唯一键失效）；部署不写空环境。`group_releases` 放 `issues` 包、无跨包外键，删除 Release 须显式清 `group_releases`；提交行按 `(organization_id, repository, key)` 跨 Release 共享保留。

无 Repository / CommitAuthor / Environment 实体，无 SCM 集成（非空 `refs`/`headCommits` 返回 400）；不存反规范化计数；排序用 `coalesce(released_at, created_at)`。`/api/0/` 端点沿用 Sentry camelCase 与 ISO 时间，内部 API 用领域 Schema 的 snake_case 与 unix 秒。
