# Console

- 不手改 `src/routeTree.gen.ts`，由 TanStack Router 生成。
- 登录插画保留 Sentry 分层几何与出血效果；动画只用 CSS，遵守 `prefers-reduced-motion`。裁剪由页面容器承担，插画栏保持 `overflow: visible`。
- 领域 `queries.ts` 管理 TanStack Query options 与 mutation，缓存按用户和项目隔离；页面组合展示组件，不复制请求契约。
- 翻译 key 使用完整字面量与 lowerCamel 点号前缀（如 `actions.*`），禁止动态拼接。
- 支持语言从词典目录推导，新增语言不改 `locale.ts`。
