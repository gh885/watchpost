# console

- 生成组件 `src/ui/components/ui/**` 不手改 DOM、ARIA 与 props（可改视觉类与变体），不重复执行 `add @sentry/scraps`。
- 登出与切账号必须在根部清空 TanStack Query 缓存。
- 面向用户的文案走 `x18n` 命令维护，不手改 locale JSON。
- 登录插画素材来自 Sentry `static/images/brandPageLayout`（`public/brand/`），插画栏保持 `overflow: visible`（裁剪由页面容器承担），动画仅用 CSS 且遵守 `prefers-reduced-motion`。
- 例外皮肤（button、input、menu、calendar、accordion、pagination、toast 及 SearchBar）保持未分层经 `src/ui/index.css` 按序引入，勿改由组件引入；改原规则，不叠加覆盖补丁。
- 深色中性色以 sentry.io 实际主题为准；只引入上游字体与 reset，不导入其 theme/variables；不复制 SVG 图标（生成组件后替换图标并移除附带依赖）。
- 空值边界：来自 `@watchpost/contract` 的领域字段保持 `Option`；组件 props、本地状态与回调用宿主原生 `undefined`，不新增 `Option.Option<T> | undefined` 与 `?: Option.Option<T>` 双重空值。
