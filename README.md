# Watchpost

Watchpost 是一个使用 TypeScript 构建、兼容 Sentry SDK 上报协议的轻量级错误监控服务，目标是覆盖事件采集、归组、Issue 处理与修复验证的核心闭环。

## 开发

```bash
vp install
vp run dev               # 启动 website
vp run dev:ui            # 启动 UI 预览
vp run dev:stories       # 启动 Storybook（组件工作台）
vp run dev:relay         # 启动上报入口
vp run dev:api           # 启动读接口
vp run db:migrate        # 执行数据库迁移
vp run ready             # 检查、死代码分析、测试并构建
vp run capture-envelope  # 用真实 SDK 采集一份 Envelope 样本
```

relay 需要 PostgreSQL。本地起库：

```bash
docker run -d --name watchpost-db -p 5432:5432 \
  -e POSTGRES_USER=watchpost -e POSTGRES_PASSWORD=watchpost -e POSTGRES_DB=watchpost \
  postgres:17
vp run db:migrate
export DATABASE_URL=postgres://watchpost:watchpost@localhost:5432/watchpost
vp run dev:relay
vp run dev:api
```

上报协议的边界见 [docs/protocol.md](docs/protocol.md)，包布局与链路见 [docs/architecture.md](docs/architecture.md)。

## 贡献流程

采用 GitHub Flow：从 `main` 创建功能分支，完成改动并通过检查后提交 PR；评审通过后合并回 `main`。分支和 PR 可使用清晰、简短的英文描述，例如 `feat/event-ingestion`。
