# Release

Release 是组织级实体，`version` 同组织唯一，事件只贡献关联行。写入顺序照 Sentry `event_manager.py`：Release → 按项目与环境记 `first_seen`/`last_seen` → Issue 与 release 关系 → 新增 Issue 计数，均在事件同一事务内完成，没有独立任务。

## 现状

- 事件带 `release` 时写 `releases`、`release_projects`、`release_project_environments`、`group_releases`；重复上报只推进 `last_seen`，不回写 `created_at`。
- 版本校验照 Sentry `Release.is_valid_version`：拒绝控制字符、斜杠、空白、`.`、`..`、`latest`，上限 250；非法只跳过关联并记日志。
- 提交与部署通过 `/api/0/organizations/:reference/releases/` 兼容 `sentry-cli`，语义抄 Sentry 的 `set_commits.py`、`releasecommit.py`、`commitfilechange.py`、`deploy.py` 与 release 端点。提交按时间倒序、过滤 `#skipsentry`、按仓库与 SHA 去重、最多 1000 条，整体替换；缺省刷新保留原元信息。部署环境名非空，最新部署写入 `release_project_environments.last_deploy_id`，未指定项目时覆盖 Release 全部项目。
- 归档写 `releases.status`（`open`/`archived`）；删除遇到仍有未解决 Issue 关联返回 400。控制台有 Explore → Releases 列表与详情（概览、提交、改动文件、部署）、Issue 列表 release 过滤与 Issue 详情可疑提交；无 Release Health 数据源时采用率与无崩溃率显示破折号。
- 「在下一个 Release 中解决」写 `group_resolutions`，锚点为解决时刻；比锚点旧或没有 Release 的事件不重开。

## 取舍

- 无 Repository 实体与 SCM 集成：`commit.repository` 存仓库名，唯一键 `(organization_id, repository, key)`；作者内联在提交行。非空 `refs`/`headCommits` 返回 400；`sentry-cli --auto` 在仓库列表为空时回退本地提交。
- 不存反规范化计数：`commit_count`、`deploy_count`、`lastCommit` 读时计算；`previous-with-commits` 按 `release_commits` 是否存在判断，返回同项目且日期不晚于目标最近 Release（目标自身有提交时返回自身）。提交行跨 Release 共享，删除 Release 只删 `release_commits`。
- 排序用 `coalesce(released_at, created_at)`，无 semver 反规范化列与 `use_finalized_order`。
- 删除保护用「仍有未解决 Issue 关联」近似 Sentry 的 `first_release` 闸门，删除时同事务清 `group_releases`。
- 无 Environment 表：环境名沿用事件字符串；`group_releases` 放 issues 包，生命周期随 Issue 级联，跨包只传 release id。
- 重开闸门判事件 Release 创建时间是否晚于解决时刻，无 semver 比较；与 5 秒宽限互不替代。
- 清理：pruner 按事件保留期删 `release_projects.last_seen` 过期的 Release，再由 issues 包清对应 `group_releases`；无跨包外键，两处必须同改；孤儿提交暂不回收。

## 缺口

SCM 集成（按 `refs` 拉提交与仓库列表）、按 release 的 Issue 统计与失败率（需 sessions 或聚合扫描）、孤儿提交清理。
