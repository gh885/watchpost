# 路线图

长期愿景是逐步对齐 Sentry 的功能覆盖。每期固定支持的 SDK、数据类型与使用场景，以**闭环完整性**作为分期标准，每期结束时，用户在真实项目上能少依赖一个外部工具。

## 分期总览

| 期  | 主题                   | 状态   | 结束时可替代                                                 |
| --- | ---------------------- | ------ | ------------------------------------------------------------ |
| 1   | 生产可用的错误监控闭环 | 已完成 | 浏览器与 Node 项目的日常 error 值班（Issues + Webhook 告警） |
| 2   | 性能与发布诊断         | 进行中 | APM 基础（Tracing / Performance）与进阶错误分诊              |
| 3   | 上下文与发现面         | 未开始 | Replay、反馈、附件、Monitors/Uptime/Crons                    |
| 4   | 平台化                 | 未开始 | 集成、SSO、审计、计量与配额经济                              |
| 5   | 深度与规模             | 未开始 | Profiling、Logs、Metrics、minidump、水平扩展                 |

## 第 1 期：错误监控闭环（已完成）

2026-12-13 收尾。验收版本 `@sentry/browser` 9.47.2 与 `@sentry/node`，产物侧按 `sentry-cli` 4.8.0 的 `sourcemap inject` 与 `sourcemap upload` 走通。SDK 升级后重新验证兼容范围。

| 退出判据     | 结论                                                                                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 接入与定位   | 两类 SDK 的压缩与转译栈都按 debug id 还原，breadcrumbs、user、request、tags、mechanism 与 contexts 齐全；缺产物或处理失败时 Issue 详情直接给出诊断与上传指引，见 [Source Maps](source-maps.md)。  |
| 通知与回归   | 新问题、次数阈值与回归都能触发 webhook。回归由 5 秒宽限与「在下一个 Release 中解决」的闸门共同决定，迟到事件按事件时间归属，见 [issues](../packages/issues/AGENTS.md) 与 [Release](releases.md)。 |
| 故障恢复     | 事件、计数与 Issue 同事务提交，inbox 去重保证重复消费不重复计数；告警走事务 outbox 与退避重试，失败可手动重试。worker 指标只定义未导出。                                                          |
| 超限与清理   | 项目小时配额与 429、`X-Sentry-Rate-Limits` 生效，浏览器读得到限流头并退避；清理覆盖正文、索引行、inbox、产物与 Release。                                                                          |
| 生命周期一致 | 正文与索引分离、半开区间时间边界、过期数据统一返回不可得并提示，见[架构](architecture.md)。Issue 行与动作事实不清理，见[已知缺口](#已知缺口)。                                                    |
| 安全与自助   | 项目、key、token 与告警都能自助配置；组织与项目隔离、落库前[脱敏](scrubbing.md)、删除行为的语义齐备。                                                                                             |

[运行验收](#运行验收)不在本期完成，上线前单独过。

## 后续期次

第 2 期进行中：commit/deploy 关联已落地（`sentry-cli` 发布管理、提交/改动文件/部署记录、归档与删除保护），Issue 合并/取消合并、条件忽略、高级搜索与活动流收敛已落地；剩余 transaction/span 与 trace 视图、性能用量与配额。评论不单独立项，归入 Issue 活动/协作子系统，与订阅、通知、收件箱和外部同步一起设计（见[架构](architecture.md)）。索引、分区与查询方案按[运行验收](#运行验收)的结果演进。

第 1 期收窄或收尾时推迟的：

- 接入：`store`/`minidump`/`security` 端点、单 item 体积上限、附件与额外上下文字段。
- 告警：邮件渠道、用户数阈值、environment 过滤、命中记录分页、投递批量重试、渠道侧的脱敏边界。
- 分诊：批量删除；条件忽略暂不支持 Until escalating 周预测。
- 管理：项目级保留期与配额界面、key 详情、令牌编辑、CSV 用量导出、按 key 限流。
- 保留：Issue 行与动作事实的清理、已删 Issue 正文的即时回收。
- 观测：实时推送（SSE/WebSocket）、worker 指标导出。
- 产物：原生与 metro 的调试符号、分片压缩的验证。

## 已知缺口

- 事实流已落地，有打日志与告警求值两个消费者，Issue 详情时间线直接读事实流；历史 `issue_activities` 已按 `activity:{id}` 回填后删除。动作事实永久保留，逐事件 `event_counted` 随事件保留期清理。评论不按独立功能实现，归入 Issue 活动/协作子系统，待通知、收件箱、订阅与外部同步一起做，见[架构](architecture.md)。
- 告警已有规则、节流、命中与 webhook 投递，控制台可增删改启停并查看命中与投递、手动重试失败投递；缺邮件渠道、用户数阈值、environment 过滤、命中记录分页与投递批量重试。
- Release 已有实体、项目/环境关联、提交与部署关联、归档与删除保护，以及「在下一个 Release 中解决」的重开闸门，控制台有列表与详情（提交、改动文件、部署记录）与 Issue 详情可疑提交；缺按 ref 拉取提交的 SCM 集成、按 release 的 Issue 统计与孤儿提交清理，见 [Release](releases.md)。
- Issue 有状态、优先级、负责人、单条删除、合并/取消合并、条件忽略（时长、次数/发生率、用户数阈值）与基于 Sentry 语法解析器的查询校验和错误反馈；高级搜索支持 `AND`/`OR`、括号、`!` 否定、任意事件标签与 `has:`、`times_seen`/`user_count` 数值比较、`first_seen`/`last_seen` 日期与 `release:` 条件，控制台提供字段与标签值/键建议。详情页的事件搜索复用同一套布尔/标签语法，按事件投影列、时间范围与标签筛选该 Issue 的事件列表、事件详情与前后导航，非法条件就地反馈并阻止请求；事件搜索不支持自由文本，也只覆盖 `events` 投影列与标签，不含正文里的 SDK、HTTP、堆栈等未索引字段。仍缺通配符、聚合字段、`first_release`/`regressed_in_release`/`issue.type`/`category`、更多分诊筛选项（bookmarks/subscribed/linked 等），以及批量删除与 Until escalating 周预测。
- 控制台覆盖组织 / 项目 / 账户三层设置，项目列表、新建项目、通用设置、Project Teams、Client Keys、个人令牌可用，其余入口是占位页；缺项目级保留期、key 详情、令牌编辑。
- 清理覆盖正文、索引行与 inbox 去重记录，Issue 行与动作事实永久增长；缺已删 Issue 正文的即时回收与过期直链文案。
- 接入覆盖用量记账、项目小时配额与 429、item 数量上限与 `client_report`；浏览器侧用 `@sentry/browser` 9.47.2 的压缩包实测过接入、debug id 匹配、上下文与 429 退避头。事件标签在写入时从原始事件 `tags` 提取到 `events.tags`，存量事件未回填。缺 store/minidump/security 端点、单 item 体积上限、附件与上下文字段。
- 脱敏按 Relay 的 `@common:filter` 在 `normalize` 落地（见 [脱敏](scrubbing.md)）；缺项目级 `sensitiveFields`/`safeFields`/IP 开关。
- Source Maps 已完成上传协议、debug id 索引、帧还原、源码上下文与控制台页面；剩余的是调试符号（原生/metro）与分片压缩的验证，见 [Source Maps](source-maps.md)。
- 用量页覆盖区间与粒度、累计/分段、客户端丢弃、各结果 score card 与按项目表；配额只能命令行设置，CSV 导出未定，按 key 限流与配额界面推迟。
- 缺实时推送（SSE/WebSocket），worker 指标只定义未装配导出。
- 测试覆盖 `unit`、`integration` 与 Playwright 浏览器冒烟三层，全部连真实 PostgreSQL 隔离库，见 [测试策略](testing.md)：纯函数层覆盖 `envelope`、`events`（脱敏、归一化、归组）、`symbolication` 与 `alerts` 求值引擎的 PBT 与 `tests/fixtures/` 冻结语料；集成层覆盖 `issues`、`releases`、`inbox`、`eventstore`、`alerts`、`worker`（含告警与投递消费者）、`api` 授权与多租户隔离矩阵，以及 `tests/integration/` 跨应用（`relay` → `worker` → `api`）闭环；浏览器冒烟（`tests/e2e/`）覆盖压缩包 `@sentry/browser` 报错 Debug ID 还原、控制台告警与失败投递手动重试、Release 回归闸门，以及跨源 `X-Sentry-Rate-Limits` 限流退避与用量展示。
- 缺变异测试常规基线与 Quint 规约（事实流提交窗口、inbox 租约与清理）；变异测试工具与配置已切到 `fallow mutation`，见 [测试策略](testing.md)。

## 运行验收

与功能分期分开。第 1 期未做，上线前单独定义部署资源、事件大小分布、项目数、持续与峰值速率、保留期，以及接入延迟、积压恢复时间与存储预算，并用压测与故障注入验证，包括备份恢复。数值在此确定后回填本节，作为运行上线的依据。

## 维护

每期完成时删掉已实现条目，只留未完成项与退出判据。阶段范围、目标与已知缺口统一维护在这里，PR 或 Issue 中的变更结论同步回本文。已知缺口按代码事实更新。

第 1 期的页面范围与交付顺序已完成，页面职责参考 [Issues](https://docs.sentry.io/product/issues/)、[Issue Details](https://docs.sentry.io/product/issues/issue-details/)、[Alerts](https://docs.sentry.io/product/monitors-and-alerts/alerts/)、[Releases](https://docs.sentry.io/product/releases/)、[Source Maps](https://docs.sentry.io/platforms/javascript/sourcemaps/troubleshooting_js/) 与 [Auth Tokens](https://docs.sentry.io/account/auth-tokens/)。
