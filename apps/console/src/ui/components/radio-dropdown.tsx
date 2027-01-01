import { IconChevron } from "@sentry/icons/chevron"
import type { ComponentProps } from "react"

import { Button } from "@/components/ui/button.tsx"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu.tsx"

export function RadioDropdown<T extends string>(p: {
  readonly value: string
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly align: Extract<ComponentProps<typeof DropdownMenuContent>["align"], "start" | "end">
  readonly prefix?: string
  readonly triggerLabel?: string | undefined
  readonly onChange: (value: T) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="button" render={<Button variant="outline" size="lg" />}>
        <span className="flex items-center gap-1.5">
          {p.prefix !== undefined && <span className="text-muted-foreground">{p.prefix}:</span>}
          <span>{p.triggerLabel ?? p.options.find((o) => o.value === p.value)?.label}</span>
        </span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={p.align} sideOffset={6}>
        <DropdownMenuRadioGroup
          value={p.value}
          onValueChange={(next: string) => {
            const matched = p.options.find((o) => o.value === next)
            if (matched !== undefined) p.onChange(matched.value)
          }}
        >
          {p.options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} closeOnClick>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
