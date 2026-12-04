# console

Watchpost 监控控制台，TanStack Start + Router + Query，组件来自 `@watchpost/ui`。

```bash
vp run console#dev
vp run console#build
```

当前使用本地预览数据，API 尚未接入；搜索、筛选与选择可交互，Seer、保存视图等动作仅提示未接入。桌面支持 `Ctrl/Cmd+B` 收起二级导航，窄屏使用导航抽屉。

## i18n

词典位于 `src/locales/{locale}/{namespace}.json`，源语言为 `zh-Hans-CN`。SSR 按请求创建 i18n 实例，语言优先读取 `watchpost.locale` cookie，否则使用 `Accept-Language`。

通过 x18n CLI 管理词条；`vp run i18n:ui` 打开编辑界面，`vp run i18n:check` 执行检查。术语表见本目录 `x18n.config.ts`，`vp run ready` 要求零警告。
