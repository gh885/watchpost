# UI

- `components/ui` 由 shadcn CLI 生成，不手改结构；外观统一放在 `src/index.css` 的未分层覆盖区。它优先于工具类，同属性 className 不保证生效，尺寸使用 size/variant。
- 使用 Scraps token，主题只认 `<html data-color-scheme>`。theme.css 已导入，不再执行 `add @sentry/scraps`，避免重复变量覆盖。
- 生成文件保留上游格式并排除 fmt/lint；stories 仍参与检查。同目录 story 使用 `.storybook/preview.tsx` 的 CSF 工厂。
- 生成组件统一从 `cn` 导入函数；components.json 的 aliases.utils 仅供 CLI 占位。
- 使用处遵循 shadcn lint：禁止原始色值、任意值和未知类；不通过 className 重写组件形状，需增加 variant 或外围布局。CardContent 允许 spacing。
