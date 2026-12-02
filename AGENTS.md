# 开发指南

## 交流与协作

- 与用户交流、项目文档和提交信息统一使用中文。
- 提交信息用 Conventional Commits 前缀（`feat:`、`fix:`、`chore:`、`docs:` 等），摘要用中文。
- 文档与提交信息说清即可，简短，不铺垫、不重复。
- 包内 `AGENTS.md` 只写代码表达不了的规范（边界、取舍、被否决的做法），类型、命名、目录能看出的不写。
- 提交前检查涉及的文档，过时内容直接删除或改写，不叠加。
- GitHub Flow：从 `main` 开短期分支，检查通过后提 PR，评审后合并。
- 拉取远程改动后用 `vp install`，开 PR 前跑 `vp run ready`，本地开发用 `vp run dev`。

## 代码规范

- 源码不写注释，用命名、类型和文档表达意图。
- 目录按职责组织，目录名承担共享前缀；不建 `utils`、`errors`、`constants` 这类集合文件。
- 不主动新增测试。
- 沿用现有 Vite+ 工具链与 workspace 包边界。
- 写 Effect 代码前先读完 `node_modules/effect/AGENTS.md`。
- skill 由 pnpm 从依赖包装到 `.agents/skills`，仓库不自带 skill。
- Fallow 只用 `fallow dead-code`。
