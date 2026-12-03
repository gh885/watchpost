# console

Watchpost 监控控制台，TanStack Start + Router + Query，组件来自 `@watchpost/ui`。

```bash
vp run console#dev
vp run console#build
```

- `src/routes`：文件路由，`/issues` 支持 `status` 查询参数。
- `src/domains/<域>`：页面与后续的查询、映射。
- `src/layout`：导航栏、二级导航与页头。
- `src/shared`：环境变量、i18n 运行时等跨域工具。

当前只有布局与占位页，API 尚未接入。

## i18n

词典在 `src/locales/{locale}/{namespace}.json`，语言为 `zh-Hans-CN`（源语言）与 `en-US`，支持列表由 `src/locales/*` 自动推导，命名空间按文件名区分。运行时是 i18next + react-i18next，资源用 `import.meta.glob` 内联，SSR 每请求一个实例，语言由 `watchpost.locale` cookie 决定，没有 cookie 时看 `Accept-Language`。

词条增删改走 x18n CLI（`vp run i18n:check`、`vp run i18n:ui`），配置见根目录 `x18n.config.ts` 与本目录 `x18n.config.ts`。术语表也在这里维护；`x18n check` 会校验术语、占位符和硬编码文案，`vp run ready` 以 `--max-warnings 0` 运行。
