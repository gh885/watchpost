import { IconSearch } from "@sentry/icons/search"

import preview from "../../../../.storybook/preview.tsx"
import { Button } from "./button.tsx"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "./empty.tsx"

const meta = preview.meta({
  component: Empty,
})

export const Default = meta.story({
  render: () => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <IconSearch aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>没有匹配的事件</EmptyTitle>
        <EmptyDescription>调整筛选条件后再试。</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm">
          清除筛选
        </Button>
      </EmptyContent>
    </Empty>
  ),
})

export default meta
