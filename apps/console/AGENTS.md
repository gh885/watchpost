# console

- `src/ui/components/ui/**` 是生成组件，不手改 DOM、ARIA 与 props（可改视觉类与变体）；不重复执行 `add @sentry/scraps`。
- 登出与切账号必须在根部清空 TanStack Query 缓存。
- 用户文案走 `x18n` 命令，不手改 locale JSON。
- 登录插画素材来自 Sentry `static/images/brandPageLayout`（`public/brand/`），插画栏保持 `overflow: visible`（裁剪由页面容器承担），动画仅用 CSS 且遵守 `prefers-reduced-motion`。
- 例外皮肤（button、input、menu、calendar、accordion、pagination、toast 与 SearchBar）保持未分层经 `src/ui/index.css` 按序引入，勿改由组件引入；改原规则，不叠加覆盖补丁。
- 深色中性色以 sentry.io 实际主题为准；只引入上游字体与 reset，不导入其 theme/variables；不复制 SVG 图标（生成组件后替换图标并移除附带依赖）。
- 空值边界：`@watchpost/contract` 领域字段保持 `Option`；组件 props、本地状态与回调沿用宿主 `undefined`，不新增 `Option.Option<T> | undefined` 与 `?: Option.Option<T>` 双重空值。
- 路由 loader：筛选与列表页只 `prefetch` 主查询，不阻塞工具栏，内容区用 Suspense 或 `QueryFallback` 管加载与错误；实体详情与设置页 `await` 主查询，详情页配 `queryOrNotFound`。需要专属骨架的页面定义 `pendingComponent`，其余走 router 默认 `PagePending`。
- 路由依赖：loader 读取 `search` 或 `context.project` 时把对应字段放进 `loaderDeps`；参数驱动的详情页用 `remountDeps` 在参数切换时重置本地状态。
- search 默认值由各领域 search 模块的 `*_DEFAULTS` 单一提供，同时喂给 `createSearchParser` 与 `stripSearchParams`，组件直接读取已填默认值的字段。
