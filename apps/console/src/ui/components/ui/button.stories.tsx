import { IconAdd } from "@sentry/icons/add"
import { IconEllipsis } from "@sentry/icons/ellipsis"

import preview from "../../../../.storybook/preview.tsx"
import { Button } from "./button.tsx"

const meta = preview.meta({
  component: Button,
  args: {
    children: "默认",
    variant: "default",
    size: "default",
  },
})

export const Variants = meta.story({
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button {...args} variant="default">
        默认
      </Button>
      <Button {...args} variant="secondary">
        次要
      </Button>
      <Button {...args} variant="outline">
        描边
      </Button>
      <Button {...args} variant="ghost">
        幽灵
      </Button>
      <Button {...args} variant="destructive">
        删除
      </Button>
      <Button {...args} variant="link">
        链接
      </Button>
    </div>
  ),
})

export const Sizes = meta.story({
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button {...args} size="xs">
        xs
      </Button>
      <Button {...args} size="sm">
        sm
      </Button>
      <Button {...args} size="default">
        default
      </Button>
      <Button {...args} size="lg">
        lg
      </Button>
    </div>
  ),
})

export const States = meta.story({
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button {...args} disabled>
        禁用
      </Button>
      <Button {...args} aria-invalid>
        校验失败
      </Button>
      <Button {...args} size="icon-sm" aria-label="更多">
        <IconEllipsis aria-hidden="true" />
      </Button>
      <Button {...args}>
        <IconAdd aria-hidden="true" />
        带图标
      </Button>
    </div>
  ),
})

export default meta
