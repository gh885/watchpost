# 路线图

逐步对齐 Sentry。每期以**闭环完整性**为分期标准：期结束时，真实项目能少依赖一个外部工具。

| 期  | 主题                   | 状态   | 结束时可替代                                                 |
| --- | ---------------------- | ------ | ------------------------------------------------------------ |
| 1   | 生产可用的错误监控闭环 | 已完成 | 浏览器与 Node 项目的日常 error 值班（Issues + Webhook 告警） |
| 2   | 性能与发布诊断         | 进行中 | APM 基础（Tracing / Performance）与进阶错误分诊              |
| 3   | 上下文与发现面         | 未开始 | Replay、反馈、附件、Monitors/Uptime/Crons                    |
| 4   | 平台化                 | 未开始 | 集成、SSO、审计、计量与配额经济                              |
| 5   | 深度与规模             | 未开始 | Profiling、Logs、Metrics、minidump、水平扩展                 |

## 第 1 期（已完成，2026-12-13）

验收版本 `@sentry/browser` 9.47.2、`@sentry/node` 与 `sentry-cli` 4.8.0；运行验收待上线前单独过，SDK 升级后复验。

## 第 2 期（进行中）

后端已齐（Release、Issue 合并/条件忽略/高级搜索、Transaction/Trace 性能聚合、按类别独立配额与用量、8 类性能问题检测）。

剩余：控制台性能页面（Transaction/Trace 列表与聚合视图）、性能用量与配额界面。评论归入 Issue 活动/协作子系统（见[架构](architecture.md)）。

## 已知缺口

- 接入：缺 `store`/`minidump`/`security` 端点、单 item 体积上限、附件、独立 span envelope item、采样与项目级脱敏开关。
- Issue：缺通配符、聚合字段、`first_release`/`regressed_in_release`、批量删除、Until escalating；事件搜索不支持自由文本；存量未回填 `events.tags`/`events.span_id`。
- Trace：缺跨项目 trace、自定义 Apdex 阈值（当前固定 `300ms`）、项目级性能检测阈值覆盖与对应控制台页面；只接收 transaction 内嵌 `spans`；存量未回填 `spans.user_key`。
- 告警：缺邮件渠道、用户数阈值、environment 过滤、命中分页、批量重试与渠道侧脱敏。
- Release：缺 SCM 集成、按 release 的 Issue 统计与孤儿提交清理。
- 保留与管理：Issue 行与动作事实永久增长；缺已删 Issue 正文即时回收、项目级保留期、部分设置页、key 详情、令牌编辑、配额界面、CSV 导出、实时推送与按 key 限流。
- 产物与测试：缺原生/metro 符号、分片压缩验证与 `fallow mutation` 常规基线。

## 运行验收

上线前定义部署资源、流量分布、保留期与预算，用压测、故障注入与备份恢复验证后回填。

## 维护

每期完成时删已实现条目，只留未完成项与退出判据。
