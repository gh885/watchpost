# UI

- shadcn 生成组件不手改结构；皮肤放 `src/styles`，`src/index.css` 只编排导入。皮肤保持未分层，优先于工具类；尺寸与形状用 size/variant，调用方 className 仅安排布局、排版与颜色。修改原规则，不叠加覆盖补丁。
- 使用 Scraps token，主题只认 `<html data-color-scheme>`；不重复执行 `add @sentry/scraps`，避免变量覆盖。
- 深色中性压面按钮沿用 sentry.io 的中性色，保留对 Scraps 默认紫调的覆盖。
- 生成文件保留上游格式，排除 fmt/lint；stories 参与检查，使用 `.storybook/preview.tsx` 的 CSF 工厂。
- 生成组件统一从 `cn` 导入函数；components.json 的 aliases.utils 仅供 CLI 占位。
- 图标从 `@sentry/icons` 显式子路径导入，不复制 SVG；生成组件后替换图标并移除附带依赖。方向与双箭头用 direction/isDouble；装饰图标设 aria-hidden，状态图标保留可访问名称。
- 遵循 shadcn lint，禁用原始色值、任意值与未知类；CardContent 允许 spacing。
- ButtonGroup 按按钮 slot 拼接，不用普通 first-child/last-child；菜单会插入焦点元素。
- 表单基于 TanStack Form，字段与提交按钮订阅各自所需状态，避免整表重渲染；错误统一交给 FieldError。
- 字段文案由调用方传入；表单加 `noValidate`，避免原生校验抢先拦截。
