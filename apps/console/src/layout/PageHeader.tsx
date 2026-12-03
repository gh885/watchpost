import type { ReactNode } from "react"
import { ChevronRightIcon } from "lucide-react"

export function PageHeader({
  title,
  crumbs,
  actions,
}: {
  readonly title: ReactNode
  readonly crumbs?: ReadonlyArray<string>
  readonly actions?: ReactNode
}) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-border bg-background px-4">
      <div className="flex min-w-0 items-center gap-1.5">
        {crumbs?.map((crumb) => (
          <span key={crumb} className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span className="truncate">{crumb}</span>
            <ChevronRightIcon className="size-3" />
          </span>
        ))}
        <h1 className="truncate text-sm font-medium">{title}</h1>
      </div>
      {actions === undefined ? null : <div className="flex items-center gap-1">{actions}</div>}
    </header>
  )
}
