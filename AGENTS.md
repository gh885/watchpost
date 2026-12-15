# 开发指南

## 交流与协作

- 与用户交流、项目文档和提交信息统一使用中文；提交信息用 Conventional Commits 前缀，摘要用中文。
- 文档与提交信息说清即可，简短，不铺垫、不重复。
- 包内 `AGENTS.md` 只写代码表达不了的规范（边界、取舍、被否决的做法），类型、命名、目录能看出的不写。
- `README.md` 只写跑起来需要的事实（命令顺序、前置条件、外部依赖），字段、端点、默认值交给 Schema、Swagger 与 `--help`；`docs/` 写协议现状、不变量、取舍与阶段目标，不写实现清单。
- 提交前检查涉及的文档，过时内容直接删除或改写，不叠加。阶段目标与已知缺口只记在 `docs/roadmap.md`。
- GitHub Flow：从 `main` 开短期分支，检查通过后提 PR，评审后合并。提交与推送可以做，开 PR 前先征得用户同意。
- 拉取远程改动后用 `vp install`，开 PR 前跑 `vp run ready`，本地开发用 `vp run dev`。
- 本地库用仓库的 `compose.yaml` 与 `.env`，不连机器上的共享实例。Docker 在 WSL 中运行，从 Windows 终端用 `wsl.exe -- docker compose ps` 查看服务。
- `vp run` 不透传环境变量，入口自己读 `.env`。

## 参考实现

- 框架性决策优先抄答案：数据模型、保留与清理、状态机、协议与查询边界这类结构问题，先对照 Sentry 源码（`D:\Code\source\sentry\src\sentry`），能抄结构就抄。
- 抄的时候落到本仓库的词汇与分层上，引用原路径（如 `services/nodestore/django/backend.py`），并在 PR 描述里写明抄了哪部分、哪部分不适用。
- 只抄结构与语义，不抄技术栈：ClickHouse TTL、Bigtable GC、taskbroker、配额服务在单库 Postgres 里没有对应物，替换方案写进 `docs/`。
- 抄不动时说明理由与替代方案，不静默自创；抄来的行为与本仓库结构冲突时改自己对齐，不保留两边差异。

## 代码规范

- 源码不写注释，用命名、类型和文档表达意图。
- Effect 核心从 `effect` 命名导入，子系统沿用官方子路径；纯类型用 `import type`，同来源混合导入用 `type` 修饰符。
- 跨包只使用公开 `exports`；不新增只为缩短导入的集合 barrel，浏览器与契约只从领域包根入口取词汇。
- 目录按职责组织，目录名承担共享前缀；不建 `utils`、`errors`、`constants` 这类集合文件。
- 测试分层与编写约定见 `docs/testing.md`；不主动新增测试，只在重构时修改失败的测试。
- 面向用户的文案进 x18n 词条，用 `x18n` 命令改，不手改 JSON。
- 缺失表达：领域与服务签名用 `Option`；`null`/`undefined` 只在边界就地转换，不进入纯函数与领域逻辑。各边界 sentinel 固定，不跨层协商：
  - URL query 与表单只有缺失：契约用 `Schema.optionalKey`，handler 入口 `Option.fromUndefinedOr`。
  - JSON body 与响应区分「缺键」与「显式 null」：用 `NullOr`，需要 Option 时用 `OptionFromNullOr`；两者都代表缺失的第三方响应才用 `Option.fromNullishOr`。
  - 存储行是 `null`：适配层用 `OptionFromNullOr` 与 `Option.getOrNull` 双向转换；确实可能读到 `undefined` 的行保留 `Schema.optional`。
  - 框架 props 与 CLI flag 沿用宿主形态（`undefined`、`Option`），不为统一而改写。
  - `Schema.OptionFromOptionalKey` 会把「键必填、值为 Option」推到浏览器调用侧，只在键缺失本身有语义时用。
- 写 Effect 代码前先读完 `node_modules/effect/AGENTS.md`。
- skill 优先由 pnpm 从依赖包装到 `.agents/skills`；上游包未内置 skill 的依赖用 `skills` CLI 装进 `.agents/skills` 并锁定在 `skills-lock.json`。
- Fallow：`vp run fallow:check` 进 `ready` 与 CI（`dead-code --type-aware` + `private-type-leaks`、`dupes`、`health`、`architecture`、`flags`；已有重复基线在 `fallow-baselines/dupes.json`，只拦新增）；PR 的 `fallow audit` 只拦本次变更引入的问题，`fallow security --gate new` 只拦新增安全候选；`fallow mutation`、`fallow security` 全量核实等按需通过 `vpx fallow` 手动跑。

## 配置分层

- 永不变、跨环境一致 → 模块内常量；改变数据语义的阈值（归一化上限、协议版本）不降级为配置。
- 随部署变化 → `@watchpost/config` 与各应用 `config.ts`。
- 随业务变化 → 项目数据与 `configRevision` 快照，不进环境变量。
- 敏感信息 → `Redacted`；secret 优先 `*_FILE` 或外部提供者，只在使用处取值。
- 运行时开关 → 项目配置行；不用全局环境变量当开关。
