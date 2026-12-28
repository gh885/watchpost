import type { ComponentProps, ReactNode } from "react"

import { StructuredValue } from "./StructuredData.tsx"

export function KeyValueCard({
  title,
  variant = "code",
  children,
}: {
  readonly title?: ReactNode
  readonly variant?: "code" | "label"
  readonly children: ReactNode
}) {
  return (
    <div className="console-issue-detail-kv-card" data-variant={variant}>
      {title !== undefined && (
        <div className="col-span-full px-1.5 py-0.5 font-medium text-foreground">{title}</div>
      )}
      {children}
    </div>
  )
}

export function KeyValueRow({
  label,
  variant = "code",
  children,
}: {
  readonly label: ReactNode
  readonly variant?: ComponentProps<typeof KeyValueCard>["variant"]
  readonly children: ReactNode
}) {
  return (
    <div className="console-issue-detail-kv-row" data-variant={variant}>
      <div className="console-issue-detail-kv-key">{label}</div>
      <div className="console-issue-detail-kv-value">{children}</div>
    </div>
  )
}

export function KeyValueValue({ value }: { readonly value: unknown }) {
  if (typeof value === "string") {
    return <span className="text-foreground">{value}</span>
  }
  return <StructuredValue value={value} maxDepth={0} quotedStrings={false} base />
}

export function KeyValueColumns({
  columns,
}: {
  readonly columns: readonly { readonly id: string; readonly rows: readonly ReactNode[] }[]
}) {
  return (
    <div className="grid grid-cols-2 items-start">
      {columns.map((column) => (
        <div key={column.id} className="console-issue-detail-key-value-column">
          {column.rows}
        </div>
      ))}
    </div>
  )
}

export function splitIntoColumns<T>(
  items: readonly T[],
  columnCount: number,
  getId: (item: T) => string,
  getSize: (item: T) => number = () => 1,
): readonly { readonly id: string; readonly items: readonly T[] }[] {
  if (items.length === 0) return []
  const total = items.reduce((sum, item) => sum + getSize(item), 0)
  const columnSize = Math.ceil(total / columnCount)
  const columns: T[][] = []
  let column: T[] = []
  let columnTotal = 0
  for (const item of items) {
    if (columnTotal >= columnSize && columns.length < columnCount - 1) {
      columns.push(column)
      column = []
      columnTotal = 0
    }
    column.push(item)
    columnTotal += getSize(item)
  }
  if (column.length > 0) columns.push(column)
  return columns.map((entries) => {
    const first = entries[0]
    const last = entries.at(-1)
    const id = `${first === undefined ? "" : getId(first)}-${last === undefined ? "" : getId(last)}-${entries.length}`
    return { id, items: entries }
  })
}
