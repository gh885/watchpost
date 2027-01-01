import type { UseQueryResult } from "@tanstack/react-query"
import {
  columnSizingFeature,
  tableFeatures,
  type ReactTable,
  type RowData,
} from "@tanstack/react-table"
import type { SortDirection } from "@watchpost/contract"

import { RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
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

export type TraceTableQuery = Pick<
  UseQueryResult<unknown, unknown>,
  "isPending" | "isLoadingError" | "isRefetchError" | "refetch"
>

export function TraceDataTable<TData extends RowData>({
  table,
  query,
  failedLabel,
  retryLabel,
  emptyTitle,
  emptyDescription,
}: {
  readonly table: ReactTable<typeof traceTableFeatures, TData>
  readonly query: TraceTableQuery
  readonly failedLabel: string
  readonly retryLabel: string
  readonly emptyTitle: string
  readonly emptyDescription: string
}) {
  const retry = () => {
    void query.refetch()
  }
  return (
    <>
      {query.isRefetchError && <RefetchErrorBanner onRetry={retry} />}
      <DataTable
        table={table}
        className="overflow-hidden rounded-md border bg-card"
        density="compact"
        isLoading={query.isPending}
        error={
          query.isLoadingError ? (
            <div className="flex items-center gap-2">
              <span>{failedLabel}</span>
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-link hover:underline"
                onClick={retry}
              >
                {retryLabel}
              </button>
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
    </>
  )
}
