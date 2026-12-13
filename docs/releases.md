# Release

Release 是组织级实体，`version` 在同一组织内唯一，事件只贡献关联行。数据面照 [Sentry](https://github.com/getsentry/sentry/blob/master/src/sentry/event_manager.py) 的写入顺序：Release → 按项目与环境记 `first_seen`/`last_seen` → Issue 与 release 的关系 → 新增 Issue 计数。

## 现状

- 事件带 `release` 时在接入事务内写 `releases`、`release_projects`、`release_project_environments`、`group_releases`；同一版本重复上报只推进 `last_seen`，不回写 `created_at`。
- 版本校验抄 Sentry 的 `Release.is_valid_version`：拒绝控制字符与斜杠、空白、`.`、`..`、`latest`，长度上限 250。非法版本只跳过关联并记日志，事件照常入库。
- 控制台：Explore → Releases 的列表与详情、Issue 列表按 release 过滤。列表里的采用率与无崩溃率没有数据源，按 Sentry 未接 Release Health 时的空态显示破折号。
- 「在下一个 Release 中解决」写 `group_resolutions`，锚点是解决时刻；比锚点旧或没有 Release 的事件不重开。

## 取舍

- **排序只按 `created_at`**。Sentry 有 semver 反规范化列、`date_released` 与 `use_finalized_order` 开关，还把比较交给 Rust relay 的 `compare_version_relay`。我们没有 relay，首期按日期排序；`released_at` 列已留，等 `sentry-cli releases finalize` 接上再参与。
- **没有 Release Health**。`adopted`/`unadopted`、adoption stage、failure rate、crash free rate 的输入是 sessions，第 3 期才有。
- **重开闸门比 Sentry 粗一档**。Sentry 判「事件 release 是否更新于解决时的 release」，我们判「事件 release 是否晚于解决时刻创建」，没有 semver 比较；闸门在 5 秒宽限之外，两层互不替代。
- **`group_releases` 放在 issues 包**：它的生命周期跟着 Issue（删除级联），版本到 release 的映射留在 releases 包，跨包只传 release id。
- **清理**：`pruner` 按事件的保留期删 `release_projects.last_seen` 过期的 release，再由 issues 包清掉对应 `group_releases`；没有跨包外键，两处必须一起改。

## 缺口

- commits 与 deploys：`sentry-cli releases set-commits`、deploy 标记、`Files Changed` 页签，第 2 期。
- 归档（`release.status`）与「有活跃 Issue 的 release 不可删」的约束。
- 按 release 的 issue 统计（new/resolved/regressed）与失败率，需要 sessions 或按 release 聚合的事件扫描。
