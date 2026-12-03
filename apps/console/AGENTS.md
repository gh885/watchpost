# Console

- Vite 的 `@` 指向 `packages/ui/src`，只为生成组件内部的 `@/components/ui/*` 引用；本应用代码统一用 `#`。
- 主题与 Toaster 依赖 `@watchpost/ui` 的 `ThemeProvider`，不要另建主题上下文。
- `src/routeTree.gen.ts` 由 TanStack Router 生成，不手改，已排除在 fmt/lint 外。
- 页面暂时只有布局与占位，数据接入前不要引入 API 客户端。
- 文案一律走词条：组件里用 `useTranslation("<namespace>")`，不写死中文或英文；namespace 与 `src/locales/<locale>/<namespace>.json` 文件名一致。
- 词条只通过 `x18n set/apply/rename/delete` 修改，不手改 JSON，否则 flat key 与占位符容易跑偏。
- 禁止拼 key（`t(\`views.${x}\`)`）；按状态分支时在 `src/layout/nav.ts` 这类映射函数里写完整字面量 key，`x18n check` 才看得到用法。
- key 统一 lowerCamel 点号前缀：动作 `actions.*`、无障碍标签 `aria.*`、筛选项 `filters.*`；文件按 `write.sort` 排序。
- 支持语言由 `src/locales/*` 自动推导，新增语言只加词典目录，不改 `locale.ts`。
