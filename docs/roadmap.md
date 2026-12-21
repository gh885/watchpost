# 路线图

逐步对齐 Sentry。每期以**闭环完整性**为分期标准：期结束时，真实项目能少依赖一个外部工具。

| 期  | 主题                   | 状态   | 结束时可替代                                                 |
| --- | ---------------------- | ------ | ------------------------------------------------------------ |
| 1   | 生产可用的错误监控闭环 | 已完成 | 浏览器与 Node 项目的日常 error 值班（Issues + Webhook 告警） |
| 2   | 性能与发布诊断         | 进行中 | APM 基础（Tracing / Performance）与进阶错误分诊              |
| 3   | 上下文与发现面         | 未开始 | Replay、反馈、附件、Monitors/Uptime/Crons                    |
| 4   | 平台化                 | 未开始 | 集成、SSO、审计、计量与配额经济                              |
| 5   | 深度与规模             | 未开始 | Profiling、Logs、Metrics、minidump、水平扩展                 |

## 第 1 期：错误监控闭环（已完成）

2026-12-13 收尾，验收版本 `@sentry/browser` 9.47.2、`@sentry/node` 与 `sentry-cli` 4.8.0。接入、符号化与诊断、事件/计数/Issue 同事务、inbox 去重、告警 outbox 重试、配额与 429、清理、租户隔离与自助配置均验收通过；运行验收未做，上线前单独过。SDK 升级后重新验证兼容范围。

## 第 2 期：性能与发布诊断（进行中）

已落地：commit/deploy 关联（发布管理、提交/改动文件/部署记录、归档与删除保护）、Issue 合并/取消合并、条件忽略、高级搜索、活动流收敛、transaction/span 落库、单条 trace 视图、Transaction 列表/明细与 Trace 列表及性能聚合 API（p50/p75/p95/p99、tpm、failure_rate、apdex、user_misery、Web Vitals 与时序趋势），以及性能用量与独立配额 API（error 与 transaction 独立小时配额、按 category 过滤与分组的用量查询、项目配置读写接口）。

剩余：性能页面（Transaction/Trace 列表与聚合视图）、性能用量与配额界面、性能问题检测。评论归入 Issue 活动/协作子系统，与订阅、通知、收件箱和外部同步一起设计（见[架构](architecture.md)）。索引、分区与查询方案按运行验收结果演进。

## 已知缺口

- 接入：缺 `store`/`minidump`/`security` 端点、单 item 体积上限、附件、额外上下文字段、独立 span envelope item 与采样；项目级 `sensitiveFields`/`safeFields`/IP 开关未做。
- Issue：缺通配符、聚合字段、`first_release`/`regressed_in_release`/`issue.type`/`category`、更多分诊筛选项（bookmarks/subscribed/linked 等）、批量删除、Until escalating 周预测；事件搜索只覆盖投影列与标签，不支持自由文本；存量事件未回填 `events.tags`，新列 `events.span_id` 只对上线后事件生效。
- Trace：缺跨项目 trace、项目/单接口自定义 Apdex 阈值（当前固定 `300ms`）、性能问题检测与对应控制台页面；只接收 transaction 内嵌 `spans`；新列 `spans.user_key` 只对上线后事务生效。
- 告警：缺邮件渠道、用户数阈值、environment 过滤、命中记录分页、投递批量重试与渠道侧脱敏边界。
- Release：缺按 ref 拉取提交的 SCM 集成、按 release 的 Issue 统计与孤儿提交清理。
- 清理与保留：Issue 行与动作事实永久增长；缺已删 Issue 正文即时回收、过期直链文案与项目级保留期。
- 控制台与管理：部分设置仍是占位页，缺 key 详情、令牌编辑、配额界面与 CSV 用量导出；缺实时推送（SSE/WebSocket）、worker 指标导出与按 key 限流。
- 产物：缺原生/metro 调试符号与分片压缩验证。
- 测试：缺变异测试常规基线；变异工具切到 `fallow mutation`，见[测试策略](testing.md)。

## 运行验收

与功能分期分开，上线前定义部署资源、事件大小分布、项目数、持续与峰值速率、保留期，以及接入延迟、积压恢复时间与存储预算，并用压测、故障注入与备份恢复验证；数值确定后回填本节。

## 维护

每期完成时删已实现条目，只留未完成项与退出判据；阶段目标与已知缺口统一维护在这里，按代码事实更新。页面参考 [Issues](https://docs.sentry.io/product/issues/)、[Issue Details](https://docs.sentry.io/product/issues/issue-details/)、[Alerts](https://docs.sentry.io/product/monitors-and-alerts/alerts/)、[Releases](https://docs.sentry.io/product/releases/)、[Source Maps](https://docs.sentry.io/platforms/javascript/sourcemaps/troubleshooting_js/) 与 [Auth Tokens](https://docs.sentry.io/account/auth-tokens/)。
