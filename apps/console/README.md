# console

Watchpost 监控控制台，使用 TanStack Start、Router、Query 与 `@watchpost/ui`。

```bash
vp run dev:console
vp run console#build
```

开发地址为 `http://localhost:4600`。登录、OAuth 与密码重置走 api 服务的 better-auth 接口；API 地址由 Vite 环境变量 `VITE_API_BASE_URL` 指定，默认 `http://localhost:4401`。认证配置见 [identity](../../packages/identity/README.md)。

OAuth 按钮常驻，未配置的提供商点击后提示不可用。Issue/Event 页面使用本地预览数据，搜索、筛选与选择可交互，其余占位动作会提示未接入。桌面用 `Ctrl/Cmd+B` 收起二级导航，窄屏使用抽屉。

登录页使用固定深色主题与 CSS 动画，素材来自 Sentry `static/images/brandPageLayout`，存于 `public/brand/`。

## i18n

词典位于 `src/locales/{locale}/{namespace}.json`，源语言为 `zh-Hans-CN`；术语表见 `x18n.config.ts`。SSR 按请求创建实例，语言优先取 `watchpost.locale` cookie，否则使用 `Accept-Language`。

通过 x18n CLI 管理词条；根目录运行 `vp run i18n:ui` 编辑，`vp run i18n:check` 检查，`vp run ready` 要求零警告。
