# console

- React Compiler 已开启，组件与 Hook 不手写 `memo`/`useMemo`/`useCallback`。
- 生成组件 `src/ui/components/ui/**` 不手改 DOM、ARIA 与 props（可改视觉类与变体），不重复执行 `add @sentry/scraps`。
- 登出与切账号必须在根部清空 TanStack Query 缓存。
- 面向用户的文案走 `x18n` 命令维护，不手改 locale JSON；key 用完整字面量与 lowerCamel 点号前缀，禁止动态拼接；抽到 `.ts` 的文案映射接收 `TFunction` 并用穷举 `switch` 返回字面量 `t("...")`。
- 登录插画素材来自 Sentry `static/images/brandPageLayout`（`public/brand/`），插画栏保持 `overflow: visible`（裁剪由页面容器承担），动画仅用 CSS 且遵守 `prefers-reduced-motion`。
- 例外皮肤（button、input、menu、calendar、accordion、pagination、toast 及 SearchBar）保持未分层经 `src/ui/index.css` 按序引入，勿改由组件引入；改原规则，不叠加覆盖补丁。
- 深色中性色以 sentry.io 实际主题为准；只引入上游字体与 reset，不导入其 theme/variables。
- 不复制 SVG 图标；生成组件后替换图标并移除附带依赖。
- ButtonGroup 按按钮 slot 拼接，禁止用 `first-child`/`last-child`（菜单会插入焦点元素）。
- 表单加 `noValidate`，校验错误统一交 `FieldError` 渲染。
