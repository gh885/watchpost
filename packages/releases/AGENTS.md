# releases

Release 是组织级实体，`version` 同组织唯一；事件只贡献关联行，不改已有 Release 的 `created_at`；写入在事件与 Issue 同一事务内，没有独立任务。`release_projects`、`release_project_environments`、`group_releases` 抄 [Sentry](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 写入顺序与语义：先 Release，再按项目与环境记 `first_seen`/`last_seen`，最后记 Issue 关联；计数（`new_groups`、`new_issues_count`）在事务内累加，不走 buffer 与缓存。

`environment` 空串表示无 environment，与 Sentry `GroupRelease.environment` 默认值一致，不引入 NULL（唯一键含 environment，NULL 会使约束失效）；部署不写空环境。`group_releases.release_id` 是普通 uuid，无跨包外键；`issue_id` 在 Issue 删除时级联；删除 Release 显式清 `group_releases`，提交行跨 Release 共享保留。

版本校验抄 Sentry `Release.is_valid_version`：拒绝控制字符、斜杠、空白、`.`、`..`、`latest`，上限 250；非法只跳过关联并记日志。提交与部署抄 Sentry `set_commits.py`、`commitfilechange.py`、`deploy.py` 与 release 端点；无 Repository、CommitAuthor、Environment 实体，仓库名/环境名是字符串，作者内联提交行，提交按 `(organization_id, repository, key)` 共享，`release_commits` 记顺序与关联；`commit_count`/`deploy_count`/`lastCommit` 读时计算，不存反规范化列；非空 `refs`/`headCommits` 无 SCM 可拉取直接拒绝，`set-commits --auto` 在仓库列表为空时回退本地提交。排序与 `previous-with-commits` 用 `coalesce(released_at, created_at)`，无 semver 列与 `use_finalized_order`。删除保护用「仍有未解决 Issue 关联」近似 Sentry 的 `first_release` 闸门。`/api/0/organizations/:reference/releases/...` 沿用 Sentry 的 camelCase 与 ISO 时间，控制台内部 API 返回领域 Schema 的 snake_case 与 unix 秒。
