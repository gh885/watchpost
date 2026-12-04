# Console

- 应用内部导入用 `#`；`@` 指向 `packages/ui/src`，仅供生成组件使用。
- 主题与 Toaster 依赖 `@watchpost/ui` 的 `ThemeProvider`，不要另建主题上下文。
- 不手改 `src/routeTree.gen.ts`；由 TanStack Router 生成。
- 当前使用本地预览数据，接入前不引入 API 客户端。
- 组件用 `useTranslation("<namespace>")`，namespace 对应词典文件名；key 必须为完整字面量，禁止动态拼接，以便静态检查。
- 词条只通过 `x18n set/apply/rename/delete` 修改；key 用 lowerCamel 点号前缀：`actions.*`、`aria.*`、`filters.*`。
- 支持语言由 `src/locales/*` 自动推导，新增语言只加词典目录，不改 `locale.ts`。
