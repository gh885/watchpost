# Console

- 应用内部导入用 `#`；`@` 指向 `packages/ui/src`，仅供生成组件使用。
- 主题与 Toaster 共用 `@watchpost/ui` 的 ThemeProvider；登录页固定深色，配色集中于 `auth.css` 的 `--auth-*`（取值引主题的固定深色语义变量）。
- 不手改 `src/routeTree.gen.ts`，由 TanStack Router 生成。
- 认证共用 better-auth 客户端；登录与重置密码页不套控制台壳。OAuth 按钮常驻，公开配置决定点击后登录还是提示未配置。
- 登录插画保留 Sentry 分层几何与出血效果；动画只用 CSS，遵守 `prefers-reduced-motion`。裁剪由页面容器承担，插画栏保持 `overflow: visible`。
- 按钮与表单复用 `@watchpost/ui`；字段校验交给 TanStack Form，业务文案由调用方传入。
- API 客户端复用 `@watchpost/api` 的 HttpApiClient；领域 `queries.ts` 管理 TanStack Query options 与 mutation，缓存按用户和项目隔离。页面组合展示组件，不复制请求契约。
- 翻译 key 使用完整字面量与 lowerCamel 点号前缀（如 `actions.*`），禁止动态拼接；词条只通过 `x18n set/apply/rename/delete` 修改。
- 支持语言从词典目录推导，新增语言不改 `locale.ts`。
