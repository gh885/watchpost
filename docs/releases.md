# Release

Release 为组织级实体，`version` 同组织唯一。写入顺序照 Sentry `event_manager.py`（Release → 项目/环境 `first_seen`/`last_seen` → Issue 关联 → 新增 Issue 计数），全部在事件同一事务内完成，重复上报只推进 `last_seen` 不改 `created_at`。版本校验照 Sentry `Release.is_valid_version`，非法仅跳过关联并记日志。

## 取舍

- 无 Repository / CommitAuthor / Environment 实体：仓库名与环境名存字符串，作者内联提交行，提交按 `(organization_id, repository, key)` 共享，删除 Release 只删 `release_commits`；无 SCM 集成，非空 `refs`/`headCommits` 返回 400（`sentry-cli --auto` 回退本地提交）。
- 不存反规范化计数：`commit_count`、`deploy_count`、`lastCommit` 读时计算；排序与 `previous-with-commits` 用 `coalesce(released_at, created_at)`，无 semver 列。
- 删除保护以「无未解决 Issue 关联」近似 Sentry `first_release` 闸门，删除时同事务清 `group_releases`。
- 「在下一个 Release 中解决」写 `group_resolutions`（锚点为解决时刻），比对事件 Release 创建时间，无 semver 比较，与 5 秒宽限互不替代。
- `group_releases` 归 `issues` 包（随 Issue 级联），pruner 删过期 Release 后须同步调 `IssueStore.forgetReleases` 清理，无跨包外键。

## 缺口

SCM 集成、按 release 的 Issue 统计与崩溃率、孤儿提交清理。
