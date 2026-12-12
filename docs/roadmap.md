# 路线图

长期愿景是逐步对齐 Sentry 的功能覆盖。每期固定支持的 SDK、数据类型与使用场景，以**闭环完整性**作为分期标准，每期结束时，用户在真实项目上能少依赖一个外部工具。

## 分期总览

| 期  | 主题                   | 结束时可替代                                                |
| --- | ---------------------- | ----------------------------------------------------------- |
| 1   | 生产可用的错误监控闭环 | 浏览器与 Node 项目的日常 error 值班（Issues + Alerts 核心） |
| 2   | 性能与发布诊断         | APM 基础（Tracing / Performance）与进阶错误分诊             |
| 3   | 上下文与发现面         | Replay、反馈、附件、Monitors/Uptime/Crons                   |
| 4   | 平台化                 | 集成、SSO、审计、计量与配额经济                             |
| 5   | 深度与规模             | Profiling、Logs、Metrics、minidump、水平扩展                |

## 第 1 期：错误监控闭环

### 退出判据

固定浏览器与 Node Sentry SDK 的验收版本，使用生产构建与真实项目验证以下结果。SDK 升级后重新验证兼容范围。

1. **接入与定位**。两类 SDK 的错误都能进入 Issue，压缩或转译后的错误栈可读，能够查看 breadcrumbs、user、request、tags、mechanism 与必要 contexts。缺少 sourcemap 或处理失败时能看到原因。
2. **通知与回归**。新问题、次数与用户数阈值、回归能触发邮件或 webhook。已解决问题再次满足回归条件时自动重开，延迟到达的历史事件遵守确定的回归规则。
3. **故障恢复**。worker 重启、任务重复消费、通知渠道故障后，事件与计数保持一致，通知可重试并可追踪。达到重试上限的失败可见且有恢复入口。
4. **容量受控**。在约定的持续流量、突发流量与保留期下，接入延迟、积压恢复时间和存储占用满足预算。超限响应与 SDK 退避有效，清理吞吐能跟上写入。
5. **生命周期一致**。正文、索引、Issue 统计采用明确的保留口径。过期数据有一致的列表、详情与直链行为，事件过期后仍能按约定识别旧问题复发。
6. **安全与自助**。用户能自行接入项目、管理 key、签发权限受限的 token 和配置告警。组织与项目的数据访问隔离、敏感字段脱敏及删除行为通过验收。

期初确定容量验收的部署资源、事件大小分布、项目数、持续与峰值速率、保留期，以及延迟、恢复时间和存储预算。数值确定后回填本节，作为退出条件。

### 能力边界

**A. 接入与可读堆栈**

- 支持范围内的多个 envelope item 都能处理。不支持类型的跳过或拒绝行为、单项失败与整包重试行为有明确契约。
- 支持错误定位所需的上下文字段，并在持久化前完成敏感字段脱敏。明确原文、处理日志与通知的脱敏边界。
- 接入有 item 级限制、项目配额与限流响应，支持 `client_report` 和 `X-Sentry-Rate-Limits`，浏览器跨域与 SDK 退避经过验证。
- 支持按 debug id 匹配 artifact bundle，展示源码上下文并保留原始栈帧，产物使用独立文件或对象存储。
- SDK 上报、产物上传与处理诊断形成可验证的接入路径，上传工具及其所需协议以验收版本为准。

**B. Release、回归与分诊**

- 基本 release 标识、项目关联、Issue 的 first/last release 与按 release 筛选可用。debug id 产物匹配可独立于 release 使用。
- 支持解决、手动重开、手动忽略与取消忽略、优先级、team/user 负责人、删除，以及对应的 Issue 活动记录。
- 自动回归产生状态转换、活动记录与告警事实。解决与回归的 environment 范围、事件时间与迟到事件规则在期初确定。
- 查询覆盖状态、项目、environment、release、负责人、时间与文本，公布支持的 Sentry 语法子集及非法查询反馈，前后端共享解析规则。

**C. 可靠告警**

- 事件处理结果与待发布事实通过同一事务提交到 outbox，规则求值与外部投递异步执行。
- 支持新 Issue、次数阈值、用户数阈值与回归规则，具备 environment 过滤、邮件与 webhook 动作、节流和静默窗口。
- 明确阈值窗口、去重键、重试与规则修订生效边界，避免重试造成重复计数或重复生成通知任务。外部渠道可能重复送达的行为可追踪。
- 规则启用前的历史事实默认不补发，启用前接收、启用后处理的积压事件归属在期初确定。
- 通知明细能解释命中、抑制与投递失败，失败任务有可控的重试入口。

**D. 管理、保留与运行保障**

- 项目创建、改名与删除、多 key 与轮换、token 自助签发与吊销已可用；项目保留期、配额与默认告警待补齐，权限覆盖所有新增资源。
- 正文、事件索引与 Issue 统计统一保留口径。Issue 身份、归组映射、解决状态与回归基线有独立的保留约定。
- 删除 Issue、删除项目、缩短保留期后的重入与清理语义明确，产物和通知记录也有保留与访问边界。
- 首期完成容量验证，具备接入拒绝、积压、处理失败、投递失败和存储清理的运行观测，支持故障恢复与备份恢复验证。

### 前置决策

以下语义在对应能力开发前确定，并补入协议或架构文档。

1. **解决与回归**。确定状态作用域、事件时间与接收时间的用途、无 release 事件、并行版本与回滚的处理规则。
2. **保留与归组身份**。确定窗口内统计与历史累计量的展示口径，以及事件过期、Issue 删除后如何识别再次上报。
3. **告警可信边界**。确定 outbox 原子性、规则版本、窗口计算、积压事件归属与通知幂等语义。
4. **接入与产物兼容范围**。固定 SDK 与上传工具版本、支持的 item、部分失败策略、debug id 匹配及产物迁移方式。
5. **查询契约**。确定语法子集、原有文本搜索的兼容行为与版本演进方式。
6. 继续沿用半开区间时间边界、正文与索引分离、数据库约束承载不变量。

### 前端页面范围

页面职责参考 Sentry 的 Issues、Alerts、Releases 与 Settings。以下覆盖首期用户旅程，页签、抽屉与独立路由的划分在交互设计时确定。

| 页面或页面组           | 对应 Sentry 页面                               | 首期用户应能完成的事                                                                                                       |
| ---------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Issues 列表            | Issues                                         | 按项目、environment、时间和查询筛选，查看趋势、事件数、受影响用户及负责人，批量分诊，进入 Issue                            |
| Issue 详情与事件浏览   | Issue Details                                  | 查看错误栈、源码、breadcrumbs 与事件上下文，切换具体事件，通过稳定链接定位事件，查看 release、活动与回归原因，完成分诊操作 |
| 告警列表               | Alerts                                         | 查看规则范围与启停状态，识别失效规则，进入配置与运行记录                                                                   |
| 告警创建与编辑         | Alert Builder / Create Alert                   | 配置首期触发条件、environment、窗口、渠道、节流与静默，校验配置并测试渠道                                                  |
| 告警详情与通知记录     | Alert Details                                  | 查看规则命中和抑制原因、投递状态及失败原因，执行授权范围内的重试                                                           |
| Release 列表与详情     | Releases / Release Details                     | 查找版本、查看关联项目和首次/最近出现时间，进入该版本的错误与回归，可作为项目下的页面或页签                                |
| 项目列表与接入引导     | Projects / SDK Setup                           | 创建项目，选择浏览器或 Node 接入方式，取得 DSN，发送验证事件，确认事件接收与处理结果                                       |
| 项目通用设置           | Project Settings                               | 修改项目、所属团队、保留期、配额与默认告警，执行项目删除                                                                   |
| 项目 key 管理          | Client Keys (DSN)                              | 查看 DSN，创建、禁用与轮换采集 key，识别旧 key 的使用情况                                                                  |
| Source Maps 与处理诊断 | Project Settings → Source Maps / Issue Details | 查看上传产物、debug id 与匹配信息，取得上传指引，从错误事件定位缺失产物或处理失败                                          |
| Token 管理             | Auth Tokens                                    | 签发、查看权限与撤销 token，创建时展示凭据，满足产物上传与 API 调用的授权需要                                              |
| 项目用量与接入状态     | Usage Stats / Project Settings                 | 查看接收、拒绝、限流、处理失败、配额与保留状态，解释事件未出现的原因                                                       |

登录、组织与项目切换、权限反馈、空状态和过期直链反馈贯穿上述页面。负责人选择使用现有组织成员与团队，成员邀请和团队管理的完整自服务安排在第 4 期。

首期导航围绕 Issues、Alerts、Releases、Projects 与 Settings 组织。事件浏览整合进 Issue 详情并支持事件直链。告警运行记录和用量放在对应详情页。

建议按接入引导 → Issues 列表与详情 → Source Maps 诊断 → 告警配置与记录 → Release 浏览 → 管理与用量补齐的顺序交付，每一步使用真实 SDK 验证。

Sentry 页面职责参考 [Issues](https://docs.sentry.io/product/issues/)、[Issue Details](https://docs.sentry.io/product/issues/issue-details/)、[Alerts](https://docs.sentry.io/product/monitors-and-alerts/alerts/)、[Creating an Alert](https://docs.sentry.io/product/monitors-and-alerts/alerts/create-alerts/)、[Releases](https://docs.sentry.io/product/releases/)、[Source Maps](https://docs.sentry.io/platforms/javascript/sourcemaps/troubleshooting_js/) 与 [Auth Tokens](https://docs.sentry.io/account/auth-tokens/)。

### 后续增强

第 2 期补充 commit/deploy 关联、`resolve in next release`、条件忽略、merge/unmerge、评论和高级搜索。完整组织审计与第三方集成进入第 4 期。

transaction/span、Replay、Profiling、Crons/Uptime、Dashboards、SSO 与计费按后续分期推进。

## 第 2–5 期

- **2 性能与发布诊断**。transaction/span 与 trace 视图、错误关联、性能用量与配额，以及进阶分诊和发布语义，基于首期容量结果演进索引、分区与查询方案。
- **3 上下文与发现面**。Session Replay（独立存储）、用户反馈、附件、ownership 自动指派、Monitors/Uptime/Crons。
- **4 平台化**。GitHub/Jira/Slack 双向集成、webhook 事件总线、插件边界、SSO/SAML、组织审计、成员与团队的全量自服务 API、统一计量与配额经济。
- **5 深度与规模**。Profiling、Logs、Metrics、minidump/breakpad、租户资源隔离与水平扩展、自托管发布形态。

## 已知缺口（沿用现有记录，待实现时核验）

- Issue 事实流（`issue_action_log`）已落地，有打日志与告警求值两个消费者。
- 告警已有规则、节流状态、命中记录与 webhook 投递（事务 outbox + 退避重试）；规则可在控制台的项目设置里增删改与启停，最近命中与投递记录（含失败投递的手动重试）一并展示（`/settings/projects/:projectId/alerts`）。邮件渠道、environment 过滤、用户数阈值、命中记录分页与投递批量重试待补齐。
- 事实流与 `issue_activities` 双写，展示面改读事实流后删掉后者；事实流的保留与清理口径未定。
- `release` 只是事件上的过滤字符串，release 实体待补齐；自动重开已按解决时间生效，但缺少 Sentry 的“仅更新 release 才重开”条件。
- Issue 已有状态、优先级、负责人修改与单条删除，合并、ignore-until、评论与批量删除待补齐。
- 控制台设置页按 Sentry 的信息结构落地：组织 / 项目 / 账户三层范围，项目列表、新建项目、项目常规、Project Teams、Client Keys（DSN）、个人令牌可用，其余入口是占位页。项目级别保留期、key 详情页（secret key、rate limit、用量图）与令牌编辑（改名、改权限、改到期）待补齐。
- 清理覆盖 `event_node` 正文、`events` 索引行与 inbox 去重记录，但 Issue 行与 Issue 活动永久增长；项目级保留期、已删 Issue 正文的即时回收、过期事件直链的文案与列表默认隐藏待补齐。
- 接入已覆盖用量记账（接收/限流/非法/SDK 自报丢弃）、项目小时配额与 429 + `X-Sentry-Rate-Limits`、item 数量上限与 `client_report`；仍缺 store/minidump/security 端点、单 item 体积上限、附件、breadcrumbs、user、request、tags、mechanism 与源码片段，浏览器 SDK 待验证。
- 控制台用量页（`/settings/organization/stats`）已可用：区间 / 粒度、累计与分段、客户端丢弃开关、各结果的 score card、按项目的用量表，状态放 URL。配额仍只能通过 `configure-project --event-quota` 设置，页面上只做展示；Sentry 的 CSV 导出、按 key 的限流表单与 `accepted_stored` 分类没有对应能力。
- 实时推送（SSE/WebSocket）待补齐，Issue 更新后跨页会移动，worker 指标只定义未装配导出。

## 维护

每期完成时删掉已实现条目，只留未完成项与退出判据。阶段范围、目标与已知缺口统一维护在这里，PR 或 Issue 中的变更结论同步回本文。已知缺口按代码事实更新。
