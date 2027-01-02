# sentry-cli 端点偏差

对照 `sentry-cli` 4.8.0（SDK 升级后复验）的 `/api/0/` 协议。端点沿用 Sentry camelCase 与 ISO 时间（内部 API 用 snake_case 与 unix 秒）。

## 产物上传

- `artifactbundle/assemble/` 返回 `created` 即视为成功（仅重复 checksum 返回 `ok`）。
- 只按 debug id 索引、无 release + url 兜底；无 debug id 的 bundle 照收（`has_debug_ids = false`）以免未配 `inject` 的 CLI 上传全败。产物索引规则见 [domains/releases.md](domains/releases.md#产物)。

## 仓库与提交

- `GET repos/` 固定返回空数组，无 SCM 集成。
- 非空 `refs`/`headCommits` 返回 400（使 `sentry-cli --auto` 回退本地提交）。

## Release 删除保护

以“无未解决 Issue 关联”近似 Sentry `first_release` 闸门，删除与保留语义见 [domains/releases.md](domains/releases.md#删除与保留)。
