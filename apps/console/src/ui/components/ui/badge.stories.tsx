import preview from "../../../../.storybook/preview.tsx"
import { Badge } from "./badge.tsx"

const meta = preview.meta({
  component: Badge,
  args: {
    children: "muted",
    variant: "default",
  },
})

export const Variants = meta.story({
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Badge {...args} variant="default">
        muted
      </Badge>
      <Badge {...args} variant="secondary">
        info
      </Badge>
      <Badge {...args} variant="destructive">
        error
      </Badge>
      <Badge {...args} variant="outline">
        outline
      </Badge>
      <Badge {...args} variant="ghost">
        ghost
      </Badge>
      <Badge {...args} variant="link">
        link
      </Badge>
    </div>
  ),
})

export const Inline = meta.story({
  render: () => (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex items-center gap-2">
        <Badge variant="destructive">error</Badge>
        <span>TypeError: cannot read property &apos;id&apos; of undefined</span>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant="outline">warning</Badge>
        <span>Slow query on eventstore insert</span>
      </div>
    </div>
  ),
})

export default meta
