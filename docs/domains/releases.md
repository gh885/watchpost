# Release 与产物

覆盖 Release 生命周期（`@watchpost/releases`）、产物上传（`@watchpost/artifacts`）与提交。`sentry-cli` 端点偏差见 [sentry-cli.md](../sentry-cli.md)，符号化流程见 [ingest.md](ingest.md)。

## Release

- 对照 Sentry `event_manager.py` 与 `Release.is_valid_version`；省略 Repository / CommitAuthor / Environment 实体与 SCM 集成，不存反规范化计数，无 semver 列。
- `environment` 用空串表示缺失（不存 NULL 防唯一键失效）；部署不写空环境。

### 删除与保留

参考 Sentry `src/sentry/models/release.py` 的 `get_unused_filter`、`src/sentry/deletions/defaults/release.py` 与 `src/sentry/releases/endpoints/release_deploys.py`。这里不使用固定 90 天、异步级联或 Sentry 特有的发布实体。自动清理沿用事件截止时间：创建、正式发布、所有项目最后出现及所有部署完成时间都早于截止点才可删除。项目环境的最近部署按完成时间与 ID 排序，不让迟到的旧部署覆盖新部署。

Release 行是入站、部署、提交替换和删除的互斥点。自动清理跳过在写行，锁后用新语句快照复查项目与部署，仅清除实际删除 ID 的跨域关联。手动删除另按指纹、Issue 顺序锁定关联，拒绝仍有未解决问题的 Release；自动保留期不因历史问题未解决而无限延长。

## 产物

- 只按 debug id 建索引，不做 url/release 兜底（`release`/`dist` 仅记录）；无 debug id 的 bundle 照收（`has_debug_ids = false`），以免未配 `inject` 的 CLI 上传全败。
- 上传响应与 `assemble` 成功判定见 [sentry-cli.md](../sentry-cli.md)；符号化只读已上传产物，不做读时懒算。

## 提交与 SCM

无 SCM 集成；`GET repos/` 固定返回空数组，非空 `refs`/`headCommits` 返回 400，使 `sentry-cli --auto` 回退本地提交。删除保护以“无未解决 Issue 关联”近似 Sentry `first_release` 闸门。
