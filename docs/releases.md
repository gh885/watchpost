# Release

Release 是组织级实体，`version` 在同一组织内唯一，事件只贡献关联行。数据面照 [Sentry](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 的写入顺序：Release → 按项目与环境记 `first_seen`/`last_seen` → Issue 与 release 的关系 → 新增 Issue 计数。

## 现状

- 事件带 `release` 时在接入事务内写 `releases`、`release_projects`、`release_project_environments`、`group_releases`；同一版本重复上报只推进 `last_seen`，不回写 `created_at`。
- 版本校验抄 Sentry 的 `Release.is_valid_version`：拒绝控制字符与斜杠、空白、`.`、`..`、`latest`，长度上限 250。非法版本只跳过关联并记日志，事件照常入库。
- 提交与部署通过 `/api/0/organizations/:reference/releases/` 兼容 `sentry-cli` 的 `releases new/set-commits/finalize/deploys/archive/restore/delete`，语义抄 Sentry 的 `models/releases/set_commits.py`、`models/releasecommit.py`、`models/commitfilechange.py`、`models/deploy.py`、`releases/endpoints/project_release_details.py` 与 `releases/endpoints/release_deploys.py`。提交按时间倒序、过滤 `#skipsentry`、按仓库与 SHA 去重、最多 1000 条，每次整体替换 Release 的提交关联；缺省刷新保留原提交元信息。`refs: []` 清空提交。
- 部署记录环境、名称、URL、起止时间；按项目与环境把最新部署写进 `release_project_environments.last_deploy_id`，未指定 `projects` 时覆盖 Release 的全部项目。
- 归档写 `releases.status`（`open`/`archived`）；删除遇到仍有未解决 Issue 关联的 Release 返回 400。
- 控制台：Explore → Releases 的列表与详情（概览、提交、改动文件、部署记录），Issue 列表按 release 过滤，Issue 详情显示首次/最近出现的 Release 与首个 Release 的可疑提交。列表里的采用率与无崩溃率没有数据源，按 Sentry 未接 Release Health 时的空态显示破折号。
- 「在下一个 Release 中解决」写 `group_resolutions`，锚点是解决时刻；比锚点旧或没有 Release 的事件不重开。

## 取舍

- **没有 Repository 实体与 SCM 集成**。`commit.repository` 直接存仓库名字符串，唯一键 `(organization_id, repository, key)`；作者内联在提交行，不拆 `CommitAuthor`。非空 `refs`/`headCommits` 返回 400：没有代码仓库集成无法拉取提交。`sentry-cli set-commits --auto` 在仓库列表为空时会自动回退到本地提交，`--local` 也直接发送提交列表。
- **不存反规范化计数与指针**。`commit_count`、`deploy_count`、`lastCommit` 读时计算；`previous-with-commits` 用 `release_commits` 是否存在判断有提交，返回不晚于目标日期、同项目且有提交的最近 Release（目标自身有提交时返回自身，与 Sentry 一致）。提交行跨 Release 共享，删除 Release 只删 `release_commits`，提交行保留。
- **日期排序用 `coalesce(released_at, created_at)`**。`finalize`/`dateReleased` 写 `released_at`，列表与 `previous-with-commits` 都按有效日期排序；仍没有 Sentry 的 semver 反规范化列与 `use_finalized_order` 开关，也没有 relay 的 `compare_version_relay`。
- **删除保护粗一档**。Sentry 禁止删除被 Issue 的 `first_release` 引用的 Release；这里没有 `first_release` 列，用「仍有未解决 Issue 关联（`group_releases`）」拦截，删除时同事务清掉对应 `group_releases`。
- **部署没有 Environment 表**。环境名沿用事件与 `release_project_environments` 的字符串口径，部署要求非空；项目与环境的最新部署指针只在 `release_project_environments` 上。
- **没有 Release Health**。`adopted`/`unadopted`、adoption stage、failure rate、crash free rate 的输入是 sessions，第 3 期才有。
- **重开闸门比 Sentry 粗一档**。Sentry 判「事件 release 是否更新于解决时的 release」，我们判「事件 release 是否晚于解决时刻创建」，没有 semver 比较；闸门在 5 秒宽限之外，两层互不替代。
- **`group_releases` 放在 issues 包**：它的生命周期跟着 Issue（删除级联），版本到 release 的映射留在 releases 包，跨包只传 release id。
- **清理**：`pruner` 按事件的保留期删 `release_projects.last_seen` 过期的 release，再由 issues 包清掉对应 `group_releases`；没有跨包外键，两处必须一起改。提交行不随 Release 清理回收，暂未清孤儿提交。

## 缺口

- SCM 集成：按 `refs` 拉取提交与仓库列表（`sentry-cli set-commits --commit` 需要）。
- 按 release 的 issue 统计（new/resolved/regressed）与失败率，需要 sessions 或按 release 聚合的事件扫描。
- 孤儿提交清理。
