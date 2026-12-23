# 路线图

逐步对齐 Sentry，策略为**先做广度、再做性能与规模深度**。广度终点线定在「单 Postgres 舒适区内，中小团队（Web + 后端服务）日常值班可彻底替代 Sentry + 拨测/Cron 监控」；达线后不再横向扩品类，切入深度优化。

| 期  | 主题                   | 状态   | 结束时可替代                                                  |
| --- | ---------------------- | ------ | ------------------------------------------------------------- |
| 1   | 生产可用的错误监控闭环 | 已完成 | 浏览器与 Node 项目的日常 error 值班（Issues + Webhook 告警）  |
| 2   | 性能与发布诊断         | 已完成 | APM 基础（Tracing / Performance）与进阶错误分诊               |
| 3   | 核心闭环补齐           | 已完成 | 生产可用值班告警、跨项目分布式 Trace、附件与用户反馈          |
| 4   | 发现面与团队落地       | 进行中 | Crons / Uptime 监控（替代独立拨测）、OIDC SSO、SCM 集成与审计 |
| 5   | 深度与规模             | 未开始 | 分区/清理、写入锁争用、聚合查询性能、压测与水平扩展           |

## 第 1 期（已完成，2026-12-13）

验收版本 `@sentry/browser` 9.47.2、`@sentry/node` 与 `sentry-cli` 4.8.0；运行验收待上线前单独过，SDK 升级后复验。

## 第 2 期（已完成，2026-12-21）

Release、Issue 合并/条件忽略/高级搜索、Transaction/Trace 性能页面与聚合、按类别独立配额与用量界面、8 类性能问题检测及对应 Issue 视图。评论归入 Issue 活动/协作子系统（见[架构](architecture.md)）。

## 第 3 期（已完成，2026-12-22）

告警规则按 `environment` 过滤（含 `event_frequency` 环境窗口隔离）+ SMTP 邮件投递、同组织跨项目分布式 Trace 联合查询与链路视图、事件附件（Attachments）与用户反馈（User Feedback）。

## 第 4 期：发现面与团队落地（进行中）

1. **轻量发现面**：~~**Crons**~~（已完成：定时任务心跳 `check_in` Envelope 与轻量 `curl` 签到、漏签/超时周期检测、故障与恢复 Outbox 通知及 `/monitors` 控制台页面）+ ~~**Uptime**~~（已完成：HTTP/HTTPS 周期拨测、SSRF 防护与安全重定向、状态码/正文断言、故障与恢复 Outbox 通知及 `/monitors/uptime` 控制台页面）。
2. **团队落地**：通用 OIDC SSO、基础 SCM 集成（GitHub / GitLab commit 关联与 Suspect Commits）、基础审计日志。

## 范围边界（不纳入当前全 Postgres 广度线）

- **Logs / Metrics / Profiling**：高吞吐、高基数列式聚合赛道，依赖 ClickHouse / 时序引擎，暂不做。
- **Session Replay**：单条体积大且强依赖对象存储（S3/MinIO）与独立回放器，暂不做。
- **Minidump / Native / Metro 符号化**：原生二进制生态重，偏离轻量 TS 定位，暂不做。
- **多租户计费与复杂配额经济**：自托管场景以按项目配额防打爆为主，暂不做。

## 已知缺口

- 接入：缺 `store`/`security` 端点、独立 span envelope item、采样与项目级脱敏开关。
- Issue：缺通配符、聚合字段、`first_release`/`regressed_in_release`、批量删除、Until escalating；事件搜索不支持自由文本；存量未回填 `events.tags`/`events.span_id`。
- Trace：缺自定义 Apdex 阈值（当前固定 `300ms`）、项目级性能检测阈值覆盖与对应控制台页面；只接收 transaction 内嵌 `spans`；存量未回填 `spans.user_key`。
- 告警：缺用户数阈值、命中分页、批量重试与渠道侧脱敏。
- Release：缺 SCM 集成、按 release 的 Issue 统计与孤儿提交清理。
- 保留与管理：Issue 行与动作事实永久增长；缺已删 Issue 正文即时回收、项目级保留期、部分设置页、key 详情、令牌编辑、CSV 导出、实时推送与按 key 限流。
- 产物与测试：缺分片压缩验证与 `fallow mutation` 常规基线。

## 运行验收

上线前定义部署资源、流量分布、保留期与预算，用压测、故障注入与备份恢复验证后回填。

## 维护

每期完成时删已实现条目，只留未完成项与退出判据。
