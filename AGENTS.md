# 开发指南

## 协作与流程

- 中文交流、文档与 Conventional Commits 提交信息，简短直白；提交前删改过时文档，不叠加。
- 文档分工：`docs/README.md` 是文档索引；包内 `AGENTS.md` 只写代码表达不了的局部约束；`README.md` 写运行事实；`docs/domains/` 写各领域模型、不变量与 Sentry 取舍；`docs/` 其余写协议、运维与跨包约定；阶段目标与缺口只记 `docs/roadmap.md`。
- GitHub Flow：从 `main` 开短期分支；开 PR 前先征得用户同意，跑 `vp run ready` 并确认 `fallow audit` 与 `fallow security --gate new` 通过；提交与推送可直接做。
- 快速反馈用 `vp check --fix` 与 `vp test run --since-last-run`；选取为空或不确定时跑全量，收尾必须跑 `vp run ready` 与 `vp run test:browser`，不以增量结果代替完整门禁；缓存排查用 `vp run --dry-run --json <task>`。
- 本地只用仓库 `compose.yaml` 与 `.env`，不连共享实例；WSL Docker 用 `wsl.exe -- docker compose ps` 查看；`vp run` 不透传环境变量，入口自读 `.env`。
- skill 优先由 pnpm 从依赖包装入 `.agents/skills`，未内置的用 `skills` CLI 装入并锁在 `skills-lock.json`。

## 参考实现

- Sentry 源码在 `D:\Code\source\`（`sentry`、`relay`、`symbolicator`、`symbolic`、`sentry-cli`、`sentry-javascript`、`sentry-rust`）。结构问题先对照对应源码，只抄结构与语义、不抄技术栈，落地后注明原路径与不适用部分（Postgres 替代方案记 `docs/`），抄不动时说明理由与替代方案。

## 代码规范

- 源码不写注释，意图由命名、类型与文档承担。
- 关注点分离：路由、handler、Worker 入口与 `layer.ts` 保持薄；状态机、校验、解析、策略与大段静态映射/序列化按职责拆成模块，不建集合 barrel。
- 重构优先 Shift left：逻辑与约束左移到领域模块和更早阶段（源头、编译期、静态检查），不在入口或下游重复防御，不靠文档与评审兜底。
- 写 Effect 代码前先读 `node_modules/effect/AGENTS.md`；测试约定见 `docs/testing.md`，不主动新增测试，只在重构破坏既有测试时修复。
- 缺失表达：领域与服务用 `Option`，`null`/`undefined` 只在边界转换——query/表单用 `Schema.optionalKey` + `Option.fromUndefinedOr`；JSON 区分缺键与 `null` 用 `NullOr`/`OptionFromNullOr`（仅第三方同义时用 `Option.fromNullishOr`）；存储行用 `OptionFromNullOr`/`Option.getOrNull`；框架 props 与 CLI flag 沿用宿主形态（`OptionFromOptionalKey` 仅在键缺失有语义时用）。
- 业务配置与运行时开关进项目配置行及 `configRevision`；改变数据语义的阈值留模块常量不配置化；跨层共享常量定义在上游源头并经 `@watchpost/contract` 转发，统一 `MAX_*`/`MIN_*`/`DEFAULT_*`/`*_VALUES` 命名，不建全局 constants 包，不留兼容别名。
