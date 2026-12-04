# 架构

单 PostgreSQL 部署，包按领域职责划分，应用负责协议与进程装配。

## 事件链路

```text
SDK → relay → envelope → ingest inbox（提交后响应）
                                  ↓
                                worker
                                  ↓
                           EventManager.save
                            ├─ ingest/normalize
                            ├─ eventtypes.describe
                            ├─ grouping.getGrouping → SHA-256
                            └─ 事务：issues + eventstore + inbox 确认
```

worker 使用 Effect scoped fibers、租约与有限重试；未完成任务在租约到期后可重新领取。重复事件在业务事务回滚后确认，不重复计数。接收时间与项目配置在入口固化，重试不替换。

## 包边界

| 包            | 职责                                      |
| ------------- | ----------------------------------------- |
| interfaces    | 事件与共享值模型、Schema                  |
| config        | 跨应用一致的环境字段与 secret 读取约定    |
| envelope      | Envelope 解帧与协议字段映射               |
| projects      | 项目凭据、启停状态与处理配置              |
| ingest        | 持久接收、租约与纯归一化                  |
| event-manager | 处理编排、事务与重复事件结果              |
| grouping      | 版本化归组组件；不访问数据库              |
| eventtypes    | 标题与位置派生                            |
| api           | HTTP 契约、错误状态与授权中间件           |
| issues        | GroupHash 到 Issue 的映射、聚合与状态审计 |
| eventstore    | 归一事件、处理依据与查询投影              |
| postgres      | 连接与事务作用域 Db                       |
| ui            | 组件与预览工作台                          |

应用依赖包，包不依赖应用。归一化、归组和描述是纯函数；PostgreSQL 适配器共用连接，跨领域事务由 EventManager 持有。

## 查询与授权

`apps/api` 通过 Effect HTTP API 中间件提供已授权项目与操作者。采集 key 仅授权上报，管理 token 仅授权所属项目。

事件列表读取摘要投影，详情读取 JSONB 与归组依据。分页按时间和唯一 ID 倒序；Issue 的 last_seen 会变化，跨页查询不提供快照保证。状态修改与审计记录同事务。

## 当前边界

尚无用户/组织、Silo、限流、脱敏、保留清理与自动回归；控制台（`apps/console`）只有布局与占位页，未接入 API。通知和外部集成落地时，需以事务 Outbox 可靠发布，不在事件事务内发起外部请求。
