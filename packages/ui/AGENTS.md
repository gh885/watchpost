# UI

- shadcn 生成组件不手改结构；皮肤按组件放 `src/styles/<组件>.css`（一组件一文件，业务域皮肤不进本包），`src/index.css` 只编排导入。皮肤保持未分层，优先于工具类，只引用 `theme.css` 的语义变量；TSX 与应用层禁止直引 `--scraps-*`，原始色值只许在 `tokens.css`，`!important` 仅限 `base.css` 的 reduced-motion 例外。尺寸与形状用 size/variant，调用方 className 仅安排布局与排版，颜色归组件皮肤。修改原规则，不叠加覆盖补丁。
- `src/components/ui` 只放 shadcn 生成组件；非官方手写组件按职责放 `src/components/<职责>`（如 `form/`、`data-table/`），内部引用 ui 原语。
- DataTable 基于 TanStack Table v9 共享 features（`dataTableFeatures`），列定义用 `createDataTableColumnHelper`；字符串表头自动渲染排序按钮（表头函数渲染交给 `DataTableColumnHeader`），对齐走列 `meta`；服务端排序/过滤/分页用 `manual*` 加受控状态，文案由调用方传入。
- SearchBar 是通用 token 化查询框（壳用已装的 shadcn InputGroup，建议面板自绘 listbox），解析/序列化在 `components/search/query.ts`；filterKeys 与文案由调用方供给，组件不做业务校验；token 的值可独立编辑，filter key 可提供 `=` / `!=` 运算符切换；输入框为空时展开整行筛选浏览器（分区标签、类型列、悬停详情与底部动作），开始输入则退回紧凑建议列表；最近搜索由调用方存储，经 `recentQueries` 传入，组件通过 `onSubmitQuery` 回报已提交的查询；值建议可经 `getValues` 异步拉取，组件负责防抖与缓存，静态 `values` 与异步二选一以便校验口径一致。
- 主题值由 `src/styles/tokens.css` 统一维护，沿用 Scraps 语义命名，深色中性色以 sentry.io 实际主题为准；上游只引入字体与 reset，不再导入其 theme/variables 或添加局部颜色覆盖。
- 主题只认 `<html data-color-scheme>` 的 light/dark；不重复执行 `add @sentry/scraps`，避免变量覆盖。
- 生成文件保留上游格式，排除 fmt/lint；stories 参与检查，使用 `.storybook/preview.tsx` 的 CSF 工厂。
- 生成组件统一从 `cn` 导入函数；components.json 的 aliases.utils 仅供 CLI 占位。
- 图标从 `@sentry/icons` 显式子路径导入，不复制 SVG；生成组件后替换图标并移除附带依赖。方向与双箭头用 direction/isDouble；装饰图标设 aria-hidden，状态图标保留可访问名称。
- 遵循 shadcn lint，禁用原始色值、任意值与未知类；CardContent 允许 spacing。
- ButtonGroup 按按钮 slot 拼接，不用普通 first-child/last-child；菜单会插入焦点元素。
- 表单基于 TanStack Form，字段与提交按钮订阅各自所需状态，避免整表重渲染；错误统一交给 FieldError。需要日历时可通过 `shadcn add calendar` 安装官方组件，再将图标与外观接入现有 UI 约定；避免覆盖已有生成组件。
- 字段文案由调用方传入；表单加 `noValidate`，避免原生校验抢先拦截。
