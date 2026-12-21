import { IconArrow } from "@sentry/icons/arrow"
import type { SortDirection } from "@watchpost/contract"

export function TraceSortHeader({
  label,
  active,
  direction,
  onClick,
}: {
  readonly label: string
  readonly active: boolean
  readonly direction: SortDirection
  readonly onClick: () => void
}) {
  return (
    <button
      type="button"
      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium whitespace-nowrap text-muted-foreground hover:text-foreground aria-[sort=ascending]:text-foreground aria-[sort=descending]:text-foreground"
      onClick={onClick}
    >
      {label}
      {active && (
        <IconArrow aria-hidden="true" direction={direction === "desc" ? "down" : "up"} size="xs" />
      )}
    </button>
  )
}
