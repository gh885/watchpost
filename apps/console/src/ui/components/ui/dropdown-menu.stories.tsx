import { IconCircleCheckmark } from "@sentry/icons/circleCheckmark"
import { IconDelete } from "@sentry/icons/delete"
import { IconEllipsis } from "@sentry/icons/ellipsis"

import preview from "../../../../.storybook/preview.tsx"
import { Button } from "./button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu.tsx"

const meta = preview.meta({
  component: DropdownMenu,
  render: () => (
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger render={<Button variant="outline" />}>操作</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>
          <IconCircleCheckmark aria-hidden="true" />
          标记已解决
        </DropdownMenuItem>
        <DropdownMenuItem>
          <IconEllipsis aria-hidden="true" />
          静音 1 小时
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <IconDelete aria-hidden="true" />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
})

export const Open = meta.story({})

export const Trigger = meta.story({
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="更多" />}>
        <IconEllipsis aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>标记已解决</DropdownMenuItem>
        <DropdownMenuItem>静音 1 小时</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
})

export default meta
