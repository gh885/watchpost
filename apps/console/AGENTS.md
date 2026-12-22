# Console

- 不手改 `src/routeTree.gen.ts`，由 TanStack Router 生成。
- 领域 `queries.ts` 管理 TanStack Query options 与 mutation，key 按组织与项目层级组合，登出与切账号在根部清空缓存；页面组合展示组件，不复制请求契约。
- 领域边界由根 `.fallowrc.json` 强制：`domains/traces` 独立于事件与 Issue，`domains/events/detail` 承接事件本体渲染且不反向依赖 `domains/issues`，`domains/issues` 内 `list/` 与 `detail/` 互不交叉引用、共用逻辑沉到 `queries.ts`/`format.ts`/`search/`/`controls/`。
- 面向用户的文案进 x18n 词条，用 `x18n` 命令改，不手改 JSON；翻译 key 用完整字面量与 lowerCamel 点号前缀（如 `actions.*`），禁止动态拼接；组件内直接调 `useTranslation`，抽到 `.ts` 的文案映射接收 `TFunction` 并用穷举 `switch` 返回字面量 `t("...")`；支持语言从词典目录推导，新增语言不改 `locale.ts`。
- 登录插画保留 Sentry 分层几何与出血效果；动画只用 CSS，遵守 `prefers-reduced-motion`，插画栏保持 `overflow: visible`，裁剪由页面容器承担。
- 用量页对齐 Sentry `organizationStats`：图表按 `outcome`+`reason`、项目表按 `project`+`outcome`，共用一个组织级接口；`abuse`/`cardinality_limited` 归入「限流」，`total` 不含「客户端丢弃」且后者默认不在图例里；区间、累计/分段与开关写进 URL。

## UI 与样式

- 跨目录用 `#/`，UI 用 `@/`，同目录相对路径。应用层用 `@/index.ts`，图表与高亮按子路径加载；UI 内部子路径互引，不反向依赖总入口。
- shadcn 生成组件不手改 DOM、ARIA 与 props（可改视觉类与变体）。例外皮肤（button、input、menu、calendar、accordion、pagination、toast 及共置 SearchBar）保持未分层、优先于工具类，经 `src/ui/index.css` 按序引入，勿改由组件引入。TSX 与应用层禁止直引 `--scraps-*`，原始色值只在 `tokens.css`，`!important` 仅限 `base.css` 的 reduced-motion 例外；尺寸与形状用 size/variant，调用方 className 只安排布局与排版，颜色归组件皮肤。改原规则，不叠加覆盖补丁。
- SearchBar 不做业务校验，filterKeys 与错误格式化由调用方给；静态 `values` 与异步 `getValues` 二选一。
- 深色中性色以 sentry.io 实际主题为准；只引入上游字体与 reset，不导入其 theme/variables 或局部覆盖。不重复执行 `add @sentry/scraps`。
- 图标从 `@sentry/icons` 显式子路径导入，不复制 SVG；生成组件后替换图标并移除附带依赖。装饰图标设 `aria-hidden`，状态图标保留可访问名称。
- ButtonGroup 按按钮 slot 拼接，不用 first-child/last-child；菜单会插入焦点元素。
- 表单字段与提交按钮订阅各自状态；错误统一交给 FieldError，文案由调用方传入，表单加 `noValidate`。
- 通用 UI 组件直接使用 `common` namespace 的 `useTranslation`；x18n 仅对 shadcn 生成目录 `src/ui/components/ui/**` 跳过 `hard-string` 检测。
