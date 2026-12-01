# 架构规划

Watchpost 使用 TypeScript、pnpm workspace 和 Effect 构建。Monorepo 以领域职责组织代码，应用负责编排和呈现，领域包承载核心模型与规则，基础设施适配器负责接入具体框架和存储。

## 目标结构

```text
apps/
  api/                 HTTP API 与 SDK 上报入口
  worker/              异步事件处理与后台任务
  web/                 产品管理界面

packages/
  relay/               接入边界：项目识别、鉴权、限流和数据转交
  ingest/              Sentry Envelope 解析、校验与 item 分派
  eventtypes/          内部事件模型、schema 与协议映射
  processing/          事件规范化、上下文提取和处理 pipeline
  grouping/            fingerprint 计算与事件归组
  eventstore/          事件存取接口与查询能力
  issues/              Issue 生命周期、状态转换与聚合规则
  projects/            项目、DSN 与项目配置
  quotas/              配额和限流策略
  notifications/       通知规则与通知渠道
  releases/            Release 信息及事件版本关联
  database/            数据库连接、迁移和仓储适配器
  shared/              经多个领域确实复用的通用能力
```

## 核心链路

```text
Sentry SDK
  → relay 接入与项目校验
  → ingest 解析 Envelope 并分派 item
  → eventtypes 映射为内部事件
  → processing 规范化与提取上下文
  → grouping 生成分组标识
  → eventstore 持久化事件并更新 issues
  → web / api 查询与处理 Issue
  → notifications 通知，releases 关联修复版本
```

接入协议与内部事件模型分离；Issue 与单次 Event 分离。事件处理链路需要支持幂等和重试，避免重复投递造成重复计数或重复创建 Issue。

## 依赖原则

- `apps/*` 依赖领域包并负责应用编排，不向领域包反向依赖。
- `ingest`、`processing`、`grouping`、`issues` 等核心领域逻辑避免依赖具体 HTTP、队列或数据库驱动。
- `database` 等基础设施适配器实现领域所需的存取接口；依赖在应用组合层注入。
- 使用 Effect 表达应用服务中的依赖、错误、并发、重试与资源生命周期；可独立描述的领域规则和转换保持纯函数。
- 以上为目标职责边界，不要求一次性创建所有包；按核心链路逐步落地，并保持清晰的输入输出契约。
