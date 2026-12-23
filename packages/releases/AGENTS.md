# releases

- 对照 Sentry `event_manager.py` 与 `Release.is_valid_version`；省略 Repository / CommitAuthor / Environment 实体与 SCM 集成（非空 `refs`/`headCommits` 返回 400 使 `sentry-cli --auto` 回退本地提交），不存反规范化计数，无 semver 列，删除保护以「无未解决 Issue 关联」近似 Sentry `first_release` 闸门。
- `environment` 用空串表示缺失（不存 NULL 防唯一键失效）；部署不写空环境。
- `group_releases` 在 `issues` 包、无跨包外键，删除 Release 必须同事务显式清理 `group_releases`。
