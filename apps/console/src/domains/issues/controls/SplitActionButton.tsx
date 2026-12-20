import { IconChevron } from "@sentry/icons/chevron"
import type { ReactNode } from "react"

import {
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/index.ts"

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
  variant,
  size,
  disabled,
  primaryDisabled,
}: {
  readonly label: ReactNode
  readonly onClick: () => void
  readonly menuLabel: string
  readonly menuTitle?: string
  readonly items: readonly SplitActionItem[]
  readonly variant?: "default" | "secondary" | "outline"
  readonly size?: "xs" | "default"
  readonly disabled?: boolean
  readonly primaryDisabled?: boolean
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
          {items.map((item) => (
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
