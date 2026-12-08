# UI

- shadcn 生成组件不手改结构（可改视觉类与变体，不改 DOM 结构、ARIA 与 props 契约）。例外皮肤（button、input、menu、calendar、sonner 及共置的 SearchBar）保持未分层、优先于工具类，经 `src/index.css` 按序引入，勿改由组件文件引入（自动样式包的顺序不可靠）。TSX 与应用层禁止直引 `--scraps-*`，原始色值只许在 `tokens.css`，`!important` 仅限 `base.css` 的 reduced-motion 例外。尺寸与形状用 size/variant，调用方 className 仅安排布局与排版，颜色归组件皮肤。修改原规则，不叠加覆盖补丁。
- SearchBar 不做业务校验，filterKeys 与文案由调用方供给；静态 `values` 与异步 `getValues` 二选一，以便校验口径一致。
- 深色中性色以 sentry.io 实际主题为准；上游只引入字体与 reset，不再导入其 theme/variables 或添加局部颜色覆盖。不重复执行 `add @sentry/scraps`，避免变量覆盖。
- 图标从 `@sentry/icons` 显式子路径导入，不复制 SVG；生成组件后替换图标并移除附带依赖。装饰图标设 aria-hidden，状态图标保留可访问名称。
- ButtonGroup 按按钮 slot 拼接，不用普通 first-child/last-child；菜单会插入焦点元素。
- 表单字段与提交按钮订阅各自所需状态，避免整表重渲染；错误统一交给 FieldError。避免覆盖已有生成组件。
- 字段文案由调用方传入；表单加 `noValidate`，避免原生校验抢先拦截。
