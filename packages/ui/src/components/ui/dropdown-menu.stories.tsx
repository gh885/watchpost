import { MoreHorizontalIcon, Trash2Icon, CircleCheckIcon } from "lucide-react"

import preview from "../../../.storybook/preview.tsx"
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
          <CircleCheckIcon />
          标记已解决
        </DropdownMenuItem>
        <DropdownMenuItem>
          <MoreHorizontalIcon />
          静音 1 小时
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <Trash2Icon />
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
        <MoreHorizontalIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>标记已解决</DropdownMenuItem>
        <DropdownMenuItem>静音 1 小时</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
})

export default meta
