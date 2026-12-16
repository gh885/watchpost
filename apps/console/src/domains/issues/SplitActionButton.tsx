import { IconChevron } from "@sentry/icons/chevron"
import type { ReactNode } from "react"

import {
  Button,
  ButtonGroup,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/index.ts"

export function SplitActionButton({
  label,
  onClick,
  menuLabel,
  items,
  variant,
  size,
  disabled,
  primaryDisabled,
}: {
  readonly label: ReactNode
  readonly onClick: () => void
  readonly menuLabel: string
  readonly items: readonly (readonly [string, () => void])[]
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
        <DropdownMenuContent align="start">
          {items.map(([itemLabel, handle]) => (
            <DropdownMenuItem key={itemLabel} onClick={handle}>
              {itemLabel}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
