import { keepPreviousData, useQuery } from "@tanstack/react-query"
import type { ProjectId, SortDirection, TransactionEventSort } from "@watchpost/contract"
import { Option } from "effect"

import { TracePagination } from "#/domains/traces/list/TracePagination.tsx"
import { traceQueries, type TraceWindowQuery } from "#/domains/traces/queries.ts"

import { TransactionEventsTable } from "./TransactionEventsTable.tsx"

export function TransactionEventsPanel({
  projectId,
  transaction,
  filters,
  status,
  sort,
  direction,
  offset,
  onSort,
  onOffsetChange,
}: {
  readonly projectId: ProjectId
  readonly transaction: string
  readonly filters: TraceWindowQuery
  readonly status: string | undefined
  readonly sort: TransactionEventSort
  readonly direction: SortDirection
  readonly offset: number
  readonly onSort: (sort: TransactionEventSort, direction: SortDirection) => void
  readonly onOffsetChange: (offset: number) => void
}) {
  const query = useQuery({
    ...traceQueries.transactionEvents(projectId, {
      ...filters,
      transaction,
      status,
      sort,
      direction,
      offset,
    }),
    placeholderData: keepPreviousData,
  })
  const items = query.data?.events ?? []
  return (
    <>
      <TransactionEventsTable
        items={items}
        projectId={projectId}
        sort={sort}
        direction={direction}
        isLoading={query.isPending}
        isError={query.isError}
        onSort={onSort}
        onRetry={() => {
          void query.refetch()
        }}
      />
      <TracePagination
        offset={offset}
        itemCount={items.length}
        hasNext={Option.isSome(query.data?.nextOffset ?? Option.none())}
        busy={query.isFetching}
        onOffsetChange={onOffsetChange}
      />
    </>
  )
}
