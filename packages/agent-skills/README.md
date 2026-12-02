# @watchpost/agent-skills

存放项目自带、需要提交到仓库的 agent skill，每个 skill 一个 `skills/<name>/SKILL.md` 目录。

pnpm 会把根依赖里带 `skills/` 的包（含本包与 `fallow`）链接到 `.agents/skills`，链接由 `.agents/skills/.gitignore` 忽略，批准记录在 `pnpm-workspace.yaml` 的 `permissions`。

本包只有文档，没有代码，不带 `src` 与构建。
