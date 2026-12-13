# releases

Release 是组织级实体，`version` 在同一组织内唯一；事件只贡献关联行，不能改写已有 Release 的 `created_at`。写入在事件与 Issue 的同一事务内完成，没有独立的任务。

`release_projects`、`release_project_environments`、`group_releases` 三张关联表抄 [Sentry](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 的写入顺序与语义：先 Release，再按项目与环境记 `first_seen`/`last_seen`，最后记 Issue 与 release 的关系。计数（`new_groups`、`new_issues_count`）直接在事务里累加，不走 Sentry 的 buffer 与缓存层。

`environment` 为空串表示事件没有 environment 字段，与 Sentry 的 `GroupRelease.environment` 默认值一致，不引入 `NULL`：这三张表的唯一键都含 `environment`，`NULL` 会让唯一约束失效。

`group_releases.release_id` 是普通 uuid，没有跨包外键，release 的删除与归档不级联到 Issue；`issue_id` 指向 `issues` 并在 Issue 删除时级联。

版本校验抄 Sentry 的 `Release.is_valid_version`：拒绝控制字符与斜杠、空白、`.`、`..`、`latest`，长度上限 250。非法版本不让事件失败，只跳过关联并记日志——Sentry 在 `_get_or_create_release_many` 里同样只捕获 `ValidationError` 后继续。

release 排序先用 `created_at`，没有抄 Sentry 的 semver 列与 `use_finalized_order`；`released_at` 已留列，等 `sentry-cli releases finalize` 接上再参与排序。
