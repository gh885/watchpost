# 路线图

逐步对齐 Sentry，策略为**先做广度、再做性能与规模深度**。广度终点线定在「单 Postgres 舒适区内，中小团队（Web + 后端服务）日常值班可彻底替代 Sentry + 拨测/Cron 监控」；达线后不再横向扩品类，切入深度优化。

| 期  | 主题                   | 状态   | 结束时可替代                                                 |
| --- | ---------------------- | ------ | ------------------------------------------------------------ |
| 1   | 生产可用的错误监控闭环 | 已完成 | 浏览器与 Node 项目的日常 error 值班（Issues + Webhook 告警） |
| 2   | 性能与发布诊断         | 已完成 | APM 基础（Tracing / Performance）与进阶错误分诊              |
| 3   | 核心闭环补齐           | 已完成 | 生产可用值班告警、跨项目分布式 Trace、附件与用户反馈         |
| 4   | 发现面与团队落地       | 已完成 | Crons / Uptime 监控与审计                                    |
| 5   | 深度与规模             | 未开始 | 分区/清理、写入锁争用、聚合查询性能、压测与水平扩展          |

## 范围边界（不纳入当前全 Postgres 广度线）

- **Logs / Metrics / Profiling**：依赖 ClickHouse / 时序引擎，暂不做。
- **Session Replay**：强依赖对象存储与独立回放器，暂不做。
- **Minidump / Native / Metro 符号化**：原生二进制生态重，暂不做。
- **通用 OIDC SSO 与 SCM 集成**：GitHub / GitLab commit 关联与 Suspect Commits 按需再议，不阻塞当前广度线。
- **多租户计费与复杂配额经济**：自托管场景以按项目配额防打爆为主，暂不做。

## 已知缺口

- 接入：缺 `store`/`security` 端点、独立 span envelope item、采样与项目级脱敏开关。
- 认证：密码重置邮件未接入（当前仅记录脱敏请求日志）。
- Issue：缺通配符、聚合字段、`first_release`/`regressed_in_release`、批量删除、Until escalating；事件搜索不支持自由文本；存量未回填 `events.tags`/`events.span_id`。
- Trace：缺自定义 Apdex 阈值、项目级性能检测阈值覆盖与对应控制台页面；只接收 transaction 内嵌 `spans`；存量未回填 `spans.user_key`。
- 告警：缺用户数阈值、命中分页、批量重试与渠道侧脱敏。
- Release：缺按 release 的 Issue 统计与孤儿提交清理。
- 审计：覆盖组织、成员、团队、项目、Key、告警与监控写操作；不含登录与个人令牌操作，better-auth 路由审计为响应后尽力写入。
- 保留与管理：Issue 行与动作事实永久增长；缺已删 Issue 正文即时回收、项目级保留期、部分设置页、key 详情、令牌编辑、CSV 导出、实时推送与按 key 限流。
- 产物与测试：缺后传产物重放补救、分片压缩验证与 `fallow mutation` 常规基线。

## 运行验收

基线验收版本：`@sentry/browser` 9.47.2、`@sentry/node` 与 `sentry-cli` 4.8.0（SDK 升级后复验）。上线前定义部署资源、流量分布、保留期与预算，用压测、故障注入与备份恢复验证后回填。

## 维护

每期完成时删已实现条目，只留未完成项与退出判据。
