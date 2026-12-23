import { IconCheckmark } from "@sentry/icons/checkmark"

import { DropdownMenuItem } from "@/components/ui/dropdown-menu.tsx"

export function EventMenuChoice({
  selected,
  onClick,
  children,
}: {
  readonly selected: boolean
  readonly onClick: () => void
  readonly children: string
}) {
  return (
    <DropdownMenuItem data-active={selected || undefined} onClick={onClick}>
      <span className="console-issue-detail-stack-menu-check">
        {selected && <IconCheckmark aria-hidden="true" />}
      </span>
      <span>{children}</span>
    </DropdownMenuItem>
  )
}
