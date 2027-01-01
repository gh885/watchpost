import { cn } from "cn"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

export type BundleMetaRow = {
  readonly label: string
  readonly value: ReactNode
  readonly className?: string
}

export function BundleMetaList({
  rows,
  className,
}: {
  readonly rows: readonly BundleMetaRow[]
  readonly className?: string
}) {
  return (
    <dl className={cn("flex flex-col gap-2 text-sm", className)}>
      {rows.map((row) => (
        <div key={row.label} className="flex gap-6">
          <dt className="w-40 shrink-0 text-muted-foreground">{row.label}</dt>
          <dd className={row.className}>{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function DebugIdList({ debugIds }: { readonly debugIds: readonly string[] }) {
  const { t } = useTranslation("settings")
  return debugIds.length === 0 ? (
    <span className="text-muted-foreground">{t("sourceMaps.noDebugIds")}</span>
  ) : (
    debugIds.map((id) => (
      <code key={id} className="text-xs">
        {id}
      </code>
    ))
  )
}
