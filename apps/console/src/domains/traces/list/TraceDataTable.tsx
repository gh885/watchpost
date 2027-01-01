import {
  columnSizingFeature,
  tableFeatures,
  type ReactTable,
  type RowData,
} from "@tanstack/react-table"
import type { SortDirection } from "@watchpost/contract"

import { DataTable, dataTableColumnMeta } from "@/components/data-table/data-table.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

export const traceTableFeatures = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

export const toggleSortDirection = <Sort extends string>(
  currentSort: Sort,
  currentDirection: SortDirection,
  nextSort: Sort,
): SortDirection => (currentSort === nextSort && currentDirection === "desc" ? "asc" : "desc")

export function TraceDataTable<TData extends RowData>({
  table,
  isLoading,
  isError,
  failedLabel,
  retryLabel,
  emptyTitle,
  emptyDescription,
  onRetry,
}: {
  readonly table: ReactTable<typeof traceTableFeatures, TData>
  readonly isLoading: boolean
  readonly isError: boolean
  readonly failedLabel: string
  readonly retryLabel: string
  readonly emptyTitle: string
  readonly emptyDescription: string
  readonly onRetry: (() => void) | undefined
}) {
  return (
    <DataTable
      table={table}
      className="overflow-hidden rounded-md border bg-card"
      density="compact"
      isLoading={isLoading}
      error={
        isError ? (
          <div className="flex items-center gap-2">
            <span>{failedLabel}</span>
            {onRetry !== undefined && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-link hover:underline"
                onClick={onRetry}
              >
                {retryLabel}
              </button>
            )}
          </div>
        ) : undefined
      }
      empty={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
            <EmptyDescription>{emptyDescription}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
