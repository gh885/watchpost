# 路线图

长期愿景是逐步对齐 Sentry 的功能覆盖。每期固定支持的 SDK、数据类型与使用场景，以**闭环完整性**作为分期标准，每期结束时，用户在真实项目上能少依赖一个外部工具。

## 分期总览

| 期  | 主题                   | 结束时可替代                                                 |
| --- | ---------------------- | ------------------------------------------------------------ |
| 1   | 生产可用的错误监控闭环 | 浏览器与 Node 项目的日常 error 值班（Issues + Webhook 告警） |
| 2   | 性能与发布诊断         | APM 基础（Tracing / Performance）与进阶错误分诊              |
| 3   | 上下文与发现面         | Replay、反馈、附件、Monitors/Uptime/Crons                    |
| 4   | 平台化                 | 集成、SSO、审计、计量与配额经济                              |
| 5   | 深度与规模             | Profiling、Logs、Metrics、minidump、水平扩展                 |

## 第 1 期：错误监控闭环

### 退出判据

固定浏览器与 Node Sentry SDK 的验收版本，使用生产构建与真实项目验证以下结果。SDK 升级后重新验证兼容范围。

1. **接入与定位**。两类 SDK 的错误都能进入 Issue，压缩或转译后的错误栈可读，能够查看 breadcrumbs、user、request、tags、mechanism 与必要 contexts。缺少 sourcemap 或处理失败时能看到原因。
2. **通知与回归**。新问题、次数阈值与回归能触发 webhook。已解决问题再次满足回归条件时自动重开，延迟到达的历史事件遵守确定的回归规则。
3. **故障恢复**。worker 重启、任务重复消费、通知渠道故障后，事件与计数保持一致，通知可重试并可追踪。达到重试上限的失败可见且有恢复入口。
4. **超限与清理**。超限响应与 SDK 退避有效，清理吞吐能跟上写入。部署资源、事件大小分布与容量预算的压测见[运行验收](#运行验收)。
5. **生命周期一致**。正文、索引、Issue 统计采用明确的保留口径。过期数据有一致的列表、详情与直链行为，事件过期后仍能按约定识别旧问题复发。
6. **安全与自助**。用户能自行接入项目、管理 key、签发权限受限的 token 和配置告警。组织与项目的数据访问隔离、敏感字段脱敏及删除行为通过验收。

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
- 查询覆盖状态、项目、environment、release、负责人、时间与文本，使用现有过滤条件。Sentry 查询语法子集与非法查询反馈不在本期，见[后续期次](#后续期次)。

**C. 可靠告警**

- 事件处理结果与待发布事实通过同一事务提交到 outbox，规则求值与外部投递异步执行。
- 支持新 Issue、次数阈值与回归规则，具备 webhook 动作、节流和静默窗口。邮件渠道、用户数阈值与 environment 过滤不在本期，见[后续期次](#后续期次)。
- 明确阈值窗口、去重键、重试与规则修订生效边界，避免重试造成重复计数或重复生成通知任务。外部渠道可能重复送达的行为可追踪。
- 规则启用前的历史事实默认不补发，启用前接收、启用后处理的积压事件归属在期初确定。
- 通知明细能解释命中、抑制与投递失败，失败任务有可控的重试入口。

**D. 管理、保留与运行保障**

- 项目创建、改名与删除、多 key 与轮换、token 自助签发与吊销已可用；项目保留期、配额与默认告警待补齐，权限覆盖所有新增资源。
- 正文、事件索引与 Issue 统计统一保留口径。Issue 身份、归组映射、解决状态与回归基线有独立的保留约定。
- 删除 Issue、删除项目、缩短保留期后的重入与清理语义明确，产物和通知记录也有保留与访问边界。
- 首期具备接入拒绝、积压、处理失败、投递失败和存储清理的运行观测；容量压测与备份恢复验证见[运行验收](#运行验收)。

### 剩余待定

1. **接入兼容范围**。固定 SDK 版本与支持的 item、部分失败策略。产物侧已定：完全兼容 `sentry-cli` 上传协议、只按 debug id 匹配，见 [Source Maps](source-maps.md)。

已定：解决与回归的判定（事件时间、5 秒宽限，见 [issues](../packages/issues/AGENTS.md)）、保留与归组身份（[架构](architecture.md)）、告警的可信边界（[alerts](../packages/alerts/AGENTS.md)）、半开区间时间边界与正文索引分离。

### 前端页面范围

页面职责参考 Sentry 的 Issues、Alerts、Releases 与 Settings。以下覆盖首期用户旅程，页签、抽屉与独立路由的划分在交互设计时确定。

| 页面或页面组           | 对应 Sentry 页面                               | 首期用户应能完成的事                                                                                                       |
| ---------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Issues 列表            | Issues                                         | 按项目、environment、时间和查询筛选，查看趋势、事件数、受影响用户及负责人，批量分诊，进入 Issue                            |
| Issue 详情与事件浏览   | Issue Details                                  | 查看错误栈、源码、breadcrumbs 与事件上下文，切换具体事件，通过稳定链接定位事件，查看 release、活动与回归原因，完成分诊操作 |
| 告警列表               | Alerts                                         | 查看规则范围与启停状态，识别失效规则，进入配置与运行记录                                                                   |
| 告警创建与编辑         | Alert Builder / Create Alert                   | 配置首期触发条件、窗口、webhook 渠道、节流与静默，校验配置与 webhook 可达性                                                |
| 告警详情与通知记录     | Alert Details                                  | 查看规则命中和抑制原因、投递状态及失败原因，执行授权范围内的重试                                                           |
| Release 列表与详情     | Releases / Release Details                     | 查找版本、查看关联项目和首次/最近出现时间，进入该版本的错误与回归，可作为项目下的页面或页签                                |
| 项目列表与接入引导     | Projects / SDK Setup                           | 创建项目，选择浏览器或 Node 接入方式，取得 DSN，发送验证事件，确认事件接收与处理结果                                       |
| 项目通用设置           | Project Settings                               | 修改项目、所属团队、保留期、配额与默认告警，执行项目删除                                                                   |
| 项目 key 管理          | Client Keys (DSN)                              | 查看 DSN，创建、禁用与轮换采集 key，识别旧 key 的使用情况                                                                  |
| Source Maps 与处理诊断 | Project Settings → Source Maps / Issue Details | 查看上传产物、debug id 与匹配信息，取得上传指引，从错误事件定位缺失产物或处理失败                                          |
| Token 管理             | Auth Tokens                                    | 签发、查看权限与撤销 token，创建时展示凭据，满足产物上传与 API 调用的授权需要                                              |
| 项目用量与接入状态     | Usage Stats / Project Settings                 | 查看接收、拒绝、限流、处理失败、配额与保留状态，解释事件未出现的原因                                                       |

登录、组织与项目切换、权限反馈、空状态与过期直链反馈贯穿上述页面。负责人取现有组织成员与团队，成员邀请与团队自服务安排在第 4 期。导航围绕 Issues、Alerts、Releases、Projects 与 Settings；事件浏览整合进 Issue 详情并支持直链。

交付顺序：接入引导 → Issues 列表与详情 → Source Maps 诊断 → 告警配置与记录 → Release 浏览 → 管理与用量补齐，每一步用真实 SDK 验证。

Sentry 页面职责参考 [Issues](https://docs.sentry.io/product/issues/)、[Issue Details](https://docs.sentry.io/product/issues/issue-details/)、[Alerts](https://docs.sentry.io/product/monitors-and-alerts/alerts/)、[Creating an Alert](https://docs.sentry.io/product/monitors-and-alerts/alerts/create-alerts/)、[Releases](https://docs.sentry.io/product/releases/)、[Source Maps](https://docs.sentry.io/platforms/javascript/sourcemaps/troubleshooting_js/) 与 [Auth Tokens](https://docs.sentry.io/account/auth-tokens/)。

### 后续期次

第 2 期补 commit/deploy 关联、`resolve in next release`、条件忽略、merge/unmerge、评论、高级搜索，以及 transaction/span 与 trace 视图、性能用量与配额；索引、分区与查询方案按[运行验收](#运行验收)的结果演进。

第 1 期收窄后推迟到后续期的：告警的邮件渠道、用户数阈值与环境过滤，通知命中记录分页与投递批量重试，Sentry 查询语法子集与非法查询反馈，按 key 限流与配额界面。

## 已知缺口

- 事实流已落地，有打日志与告警求值两个消费者；与 `issue_activities` 双写，展示面改读事实流后删掉后者，事实流的保留与清理口径未定。
- 告警已有规则、节流、命中与 webhook 投递（事务 outbox + 退避重试），控制台可增删改启停并查看命中与投递、手动重试失败投递；本期不再补邮件渠道、用户数阈值、environment 过滤、命中记录分页与投递批量重试。
- Release 已有实体、项目/环境关联与「在下一个 Release 中解决」的重开闸门，控制台有列表与详情；缺 commits/deploys、归档与按 release 的 Issue 统计，见 [Release](releases.md)。
- Issue 有状态、优先级、负责人与单条删除；缺合并、ignore-until、评论、批量删除。
- 控制台覆盖组织 / 项目 / 账户三层设置，项目列表、新建项目、通用设置、Project Teams、Client Keys、个人令牌可用，其余入口是占位页；缺项目级保留期、key 详情、令牌编辑。
- 清理覆盖正文、索引行与 inbox 去重记录，Issue 行与活动永久增长；缺已删 Issue 正文的即时回收与过期直链文案。
- 接入覆盖用量记账、项目小时配额与 429、item 数量上限与 `client_report`；缺 store/minidump/security 端点、单 item 体积上限、附件与上下文字段，浏览器 SDK 待验证。
- Source Maps 已完成上传协议、debug id 索引、帧还原、源码上下文与控制台页面（项目 Source Maps 列表与详情、Issue 详情的诊断提示）；剩余的是调试符号（原生/metro）与分片压缩的验证，见 [Source Maps](source-maps.md)。
- 用量页覆盖区间与粒度、累计/分段、客户端丢弃、各结果 score card 与按项目表；配额只能命令行设置，CSV 导出未定，按 key 限流与配额界面推迟。
- 缺实时推送（SSE/WebSocket），worker 指标只定义未装配导出。

## 运行验收

与功能分期分开。功能闭环稳定后单独定义部署资源、事件大小分布、项目数、持续与峰值速率、保留期，以及接入延迟、积压恢复时间与存储预算，并用压测与故障注入验证，包括备份恢复。数值在此确定后回填本节，作为运行上线的依据。

## 维护

每期完成时删掉已实现条目，只留未完成项与退出判据。阶段范围、目标与已知缺口统一维护在这里，PR 或 Issue 中的变更结论同步回本文。已知缺口按代码事实更新。
