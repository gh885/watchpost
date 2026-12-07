# console

Watchpost 监控控制台，使用 TanStack Start、Router、Query 与 `@watchpost/ui`。

```bash
vp run dev:console
vp run console#build
```

开发地址为 `http://localhost:4600`。登录、OAuth 与密码重置走 api 服务的 better-auth 接口；API 地址由 Vite 环境变量 `VITE_API_BASE_URL` 指定，默认 `http://localhost:4401`。认证配置见 [identity](../../packages/identity/README.md)。

OAuth 按钮常驻，未配置的提供商点击后提示不可用。登录后读取当前组织可访问的项目，项目 ID、搜索和筛选保存在 URL 中。Issue 保留原有组合筛选栏和紧凑表格，支持服务端搜索、状态/级别/时间筛选、游标翻页和每 10 秒刷新；排序作用于已加载记录。详情可解决、归档及重新打开，并查看关联事件。事件支持环境、Release、时间筛选和分页，详情展示归一内容与归组依据。桌面用 `Ctrl/Cmd+B` 收起二级导航，窄屏使用抽屉。

`shared/api` 通过 `@watchpost/api` 的 `HttpApiClient` 复用契约，携带会话 cookie 并传递取消信号。各领域的 `queries.ts` 定义 TanStack Query options、缓存键与 mutation；查询缓存按用户和项目隔离，退出登录时清空。页面组合工具栏、列表、详情和共享加载/错误/空态组件；状态修改成功后更新详情缓存并使列表失效。后端尚不提供的趋势、用户数、优先级、负责人和项目图标暂用演示数据，表格下方有说明；负责人操作仅保存在组件内，环境选择仅更新 URL 并提示暂不支持筛选。

`routes/__root.tsx` 统一选择布局，默认使用控制台布局；登录与重置密码路由通过 `staticData.layout: "auth"` 使用认证布局。领域 `search.ts` 定义 URL 搜索参数类型与解析规则。

登录页使用固定深色主题与 CSS 动画，素材来自 Sentry `static/images/brandPageLayout`，存于 `public/brand/`。

## i18n

词典位于 `src/locales/{locale}/{namespace}.json`，源语言为 `zh-Hans-CN`；术语表见 `x18n.config.ts`。SSR 按请求创建实例，语言优先取 `watchpost.locale` cookie，否则使用 `Accept-Language`。

通过 x18n CLI 管理词条；根目录运行 `vp run i18n:ui` 编辑，`vp run i18n:check` 检查，`vp run ready` 要求零警告。
