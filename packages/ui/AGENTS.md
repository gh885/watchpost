# UI

- `src/components/ui/**` 由 `pnpm dlx shadcn@latest add <name>` 生成，不手改结构；组件长相统一在 `src/index.css` 末尾的未分层覆盖区块里调。
- 那片覆盖规则不进 `@layer`，才能压过生成组件的工具类；代价是同名属性的 `className` 覆盖失效，尺寸走组件的 `size`/`variant`。
- 颜色、间距、阴影一律用 `--scraps-*`，不写字面色值；深浅色只认 `<html data-color-scheme>`，不用 `.dark` 类。
- 生成组件保持上游格式（无分号），根 `vite.config.ts` 用 `ignorePatterns: ["packages/ui/src/components/ui/**", "!packages/ui/src/components/ui/*.stories.tsx"]` 把整目录排除出 `fmt`/`lint`，再把 story 单独放回来。
- story 与组件同目录（`button.tsx` / `button.stories.tsx`），用 CSF 4 工厂：`import preview from "../../../.storybook/preview.tsx"`，然后 `preview.meta()` / `meta.story()`；组件没有的属性别往 story 里传。
- 新增组件后跑 `vp run ready`；`.fallowrc.json` 已忽略该目录的内部导出与未采用文件。

## 设计系统 lint

`@shadcn/lint` 挂在根 `vite.config.ts` 的 `lint.jsPlugins`（命名空间 `shadcn`），只约束 `components/ui` 之外的使用处：

- `no-raw-colors`：禁止 Tailwind 调色板（`bg-red-500`）和未声明的 token，只认 `index.css` 的 `@theme`。
- `no-arbitrary-values`：禁止 `p-[13px]` 这类脱轨值，会给出同尺度的替代类。
- `no-unknown-classes`：标出 Tailwind 生成不出来的类名。
- `no-restyle`：组件自己拥有间距与形状。允许 `layout` / `typography` / `color`，`CardContent` 另有允许 `spacing` 的 contract；需要别的间距就加 variant，或在外面包一层 `div`。

`components.json` 的 `registries.@sentry` 指向 Scraps registry，但别再 `add @sentry/scraps`——token 已经通过 `@import "@sentry/scraps/theme.css"` 引入，重复注入的 CSS 变量会互相覆盖。生成组件统一 `import { cn } from "cn"`，`aliases.utils` 只是 CLI 的占位。
