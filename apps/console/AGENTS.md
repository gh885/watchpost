# Console

- 不手改 `src/routeTree.gen.ts`，由 TanStack Router 生成。
- 领域 `queries.ts` 管理 TanStack Query options 与 mutation，缓存按用户和项目隔离；页面组合展示组件，不复制请求契约。
- 翻译 key 使用完整字面量与 lowerCamel 点号前缀（如 `actions.*`），禁止动态拼接。支持语言从词典目录推导，新增语言不改 `locale.ts`。
- 登录插画保留 Sentry 分层几何与出血效果；动画只用 CSS，遵守 `prefers-reduced-motion`。裁剪由页面容器承担，插画栏保持 `overflow: visible`。
- 用量页对齐 Sentry 的 `organizationStats`：图表按 `outcome`+`reason`、项目表按 `project`+`outcome`，共用一个组织级接口；`abuse` 与 `cardinality_limited` 归入「限流」，`total` 不含「客户端丢弃」，后者默认不在图例里；区间、累计/分段与开关写进 URL。

## UI 与样式

- 跨目录用 `#/`，UI 用 `@/`，同目录保留相对路径。应用层使用 `@/index.ts`，图表与高亮按子路径加载，不并入总入口；UI 内部组件互引使用子路径，不反向依赖总入口。
- shadcn 生成组件不手改结构（可改视觉类与变体，不改 DOM 结构、ARIA 与 props 契约）。例外皮肤（button、input、menu、calendar、accordion、pagination、toast 及共置的 SearchBar）保持未分层、优先于工具类，经 `src/ui/index.css` 按序引入，勿改由组件文件引入（自动样式包的顺序不可靠）。TSX 与应用层禁止直引 `--scraps-*`，原始色值只许在 `tokens.css`，`!important` 仅限 `base.css` 的 reduced-motion 例外。尺寸与形状用 size/variant，调用方 className 仅安排布局与排版，颜色归组件皮肤。修改原规则，不叠加覆盖补丁。
- SearchBar 不做业务校验，filterKeys 与文案由调用方供给；静态 `values` 与异步 `getValues` 二选一。
- 深色中性色以 sentry.io 实际主题为准；上游只引入字体与 reset，不再导入其 theme/variables 或添加局部颜色覆盖。不重复执行 `add @sentry/scraps`。
- 图标从 `@sentry/icons` 显式子路径导入，不复制 SVG；生成组件后替换图标并移除附带依赖。装饰图标设 aria-hidden，状态图标保留可访问名称。
- ButtonGroup 按按钮 slot 拼接，不用普通 first-child/last-child；菜单会插入焦点元素。
- 表单字段与提交按钮订阅各自所需状态，避免整表重渲染；错误统一交给 FieldError。字段文案由调用方传入，表单加 `noValidate`。
- x18n 用法扫描排除 `src/ui/**`：UI kit 文案由调用方传入。
