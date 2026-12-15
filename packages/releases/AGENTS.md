# releases

Release 是组织级实体，`version` 在同一组织内唯一；事件只贡献关联行，不能改写已有 Release 的 `created_at`。写入在事件与 Issue 的同一事务内完成，没有独立的任务。

`release_projects`、`release_project_environments`、`group_releases` 三张关联表抄 [Sentry](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 的写入顺序与语义：先 Release，再按项目与环境记 `first_seen`/`last_seen`，最后记 Issue 与 release 的关系。计数（`new_groups`、`new_issues_count`）直接在事务里累加，不走 Sentry 的 buffer 与缓存层。

`environment` 为空串表示事件没有 environment 字段，与 Sentry 的 `GroupRelease.environment` 默认值一致，不引入 `NULL`：这三张表的唯一键都含 `environment`，`NULL` 会让唯一约束失效。部署不写空环境。

`group_releases.release_id` 是普通 uuid，没有跨包外键，release 的删除与归档不级联到 Issue；`issue_id` 指向 `issues` 并在 Issue 删除时级联。删除 Release 时显式清 `group_releases`，提交行保留（跨 Release 共享）。

版本校验抄 Sentry 的 `Release.is_valid_version`：拒绝控制字符与斜杠、空白、`.`、`..`、`latest`，长度上限 250。非法版本不让事件失败，只跳过关联并记日志——Sentry 在 `_get_or_create_release_many` 里同样只捕获 `ValidationError` 后继续。

提交与部署语义抄 Sentry 的 `models/releases/set_commits.py`、`models/commitfilechange.py`、`models/deploy.py`、`releases/endpoints/release_deploys.py`。没有 Repository、CommitAuthor、Environment 实体：仓库名与环境名是字符串，作者内联在提交行。提交行按 `(organization_id, repository, key)` 共享，`release_commits` 只记顺序与关联；`commit_count`、`deploy_count`、`lastCommit` 读时计算，不存反规范化列。非空 `refs`/`headCommits` 没有代码仓库集成可拉取，直接拒绝；`sentry-cli set-commits --auto` 在仓库列表为空时回退到本地提交，不依赖 refs 流程。

排序与 `previous-with-commits` 的日期用 `coalesce(released_at, created_at)`，`released_at` 由 CLI finalize 写入；没有抄 Sentry 的 semver 列与 `use_finalized_order`。删除保护用「仍有未解决的 Issue 关联」近似 Sentry 的 `first_release` 闸门，因为本仓库没有保留 Issue 的 `first_release` 列。

`/api/0/organizations/:reference/releases/...` 是对 `sentry-cli` 的兼容边界，响应沿用 Sentry 的 camelCase 字段与 ISO 8601 时间；控制台走 `/api/:projectId/releases/...`，返回领域 Schema 的 snake_case 与 unix 秒。
