import { cn } from "cn"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

export const formatBytes = (bytes: number): string => {
  const units = ["B", "KiB", "MiB", "GiB"]
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`
}

export function BundleMetaList({
  rows,
  className,
}: {
  readonly rows: readonly {
    readonly label: string
    readonly value: ReactNode
    readonly className?: string
  }[]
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
