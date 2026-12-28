import { IconChevron } from "@sentry/icons/chevron"
import type { ComponentProps, ReactNode } from "react"

import { ButtonGroup } from "@/components/ui/button-group.tsx"
import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

export type SplitActionItem = {
  readonly label: string
  readonly detail?: string
  readonly onSelect: () => void
}

export function SplitActionButton({
  label,
  onClick,
  menuLabel,
  menuTitle,
  items,
  menuContent,
  variant,
  size,
  disabled,
  primaryDisabled,
}: {
  readonly label: ReactNode
  readonly onClick: () => void
  readonly menuLabel: string
  readonly menuTitle?: string | undefined
  readonly items?: readonly SplitActionItem[] | undefined
  readonly menuContent?: ReactNode | undefined
  readonly variant?:
    | Extract<ComponentProps<typeof Button>["variant"], "default" | "secondary" | "outline">
    | undefined
  readonly size?: Extract<ComponentProps<typeof Button>["size"], "xs" | "default"> | undefined
  readonly disabled?: boolean | undefined
  readonly primaryDisabled?: boolean | undefined
}) {
  return (
    <ButtonGroup>
      <Button
        variant={variant}
        size={size}
        disabled={primaryDisabled ?? disabled}
        onClick={onClick}
      >
        {label}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-slot="button"
          render={
            <Button
              variant={variant}
              size={size === "xs" ? "icon-xs" : "icon"}
              disabled={disabled}
              aria-label={menuLabel}
            />
          }
        >
          <IconChevron aria-hidden="true" direction="down" size="xs" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          {menuTitle !== undefined && (
            <DropdownMenuGroup>
              <DropdownMenuLabel>{menuTitle}</DropdownMenuLabel>
            </DropdownMenuGroup>
          )}
          {menuContent ??
            items?.map((item) => (
              <DropdownMenuItem key={item.label} onClick={item.onSelect}>
                <span className="flex min-w-0 flex-col">
                  <span>{item.label}</span>
                  {item.detail !== undefined && (
                    <span className="text-xs text-muted-foreground">{item.detail}</span>
                  )}
                </span>
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
