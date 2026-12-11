import { IconChevron } from "@sentry/icons/chevron"
import type { ReactNode } from "react"

export function PageHeader({
  leading,
  title,
  crumbs,
  actions,
}: {
  readonly leading?: ReactNode
  readonly title?: ReactNode
  readonly crumbs?: readonly string[]
  readonly actions?: ReactNode
}) {
  return (
    <header className="console-page-header flex min-w-0 flex-none items-center justify-between gap-4 border-b py-0 px-4 bg-surface">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {leading ?? (
          <>
            {crumbs?.map((crumb) => (
              <span key={crumb} className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <span className="truncate">{crumb}</span>
                <IconChevron aria-hidden="true" direction="right" className="size-3" />
              </span>
            ))}
            <h1 className="truncate text-sm font-medium">{title}</h1>
          </>
        )}
      </div>
      {actions === undefined ? null : (
        <div className="console-page-actions flex flex-none items-center gap-1.5">{actions}</div>
      )}
    </header>
  )
}
