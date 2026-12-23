import { cn } from "cn"
import type { ReactNode } from "react"

export function SettingsCard({
  title,
  description,
  action,
  children,
}: {
  readonly title: string
  readonly description?: ReactNode
  readonly action?: ReactNode
  readonly children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-md border bg-card">
      <header className="flex items-start justify-between gap-4 border-b px-4 py-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-xs leading-none font-medium text-foreground uppercase">{title}</h2>
          {description === undefined ? null : (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
        {action === undefined ? null : (
          <div className="flex flex-none items-center gap-2">{action}</div>
        )}
      </header>
      <div>{children}</div>
    </section>
  )
}

export function SettingsRow({
  label,
  description,
  children,
  className,
}: {
  readonly label: ReactNode
  readonly description?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}) {
  return (
    <div className={cn("console-settings-row", className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-sm leading-tight">{label}</span>
        {description === undefined ? null : (
          <span className="text-xs leading-tight text-muted-foreground">{description}</span>
        )}
      </div>
      {children === undefined ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      )}
    </div>
  )
}

export function SettingsToolbar({
  children,
  actions,
}: {
  readonly children?: ReactNode
  readonly actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {children === undefined ? null : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>
      )}
      {actions === undefined ? null : (
        <div className="flex flex-none items-center gap-2">{actions}</div>
      )}
    </div>
  )
}

export function SettingsPage({
  children,
  width = "wide",
}: {
  readonly children: ReactNode
  readonly width?: "wide" | "narrow"
}) {
  return (
    <div
      data-scroll-restoration-id="console-scroll"
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
    >
      <div
        className={cn("mx-auto flex w-full flex-col gap-4", width === "narrow" ? "max-w-2xl" : "")}
      >
        {children}
      </div>
    </div>
  )
}
