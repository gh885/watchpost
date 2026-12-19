import type { ReactNode } from "react"

import { QueryError } from "#/shared/query/feedback.tsx"
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  Skeleton,
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from "@/index.ts"

export const ReleaseTableCard = ({
  headers,
  children,
}: {
  readonly headers: readonly string[]
  readonly children: ReactNode
}) => (
  <div className="overflow-hidden rounded-md border bg-card">
    <Table data-density="compact">
      <TableHeader>
        <TableRow>
          {headers.map((header) => (
            <TableHead key={header}>{header}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  </div>
)

export const ReleaseQueryTable = <T, Item>({
  query,
  select,
  emptyTitle,
  headers,
  renderRow,
}: {
  readonly query: {
    readonly data: T | undefined
    readonly isPending: boolean
    readonly isError: boolean
    readonly refetch: () => unknown
  }
  readonly select: (data: T) => readonly Item[]
  readonly emptyTitle: string
  readonly headers: readonly string[]
  readonly renderRow: (item: Item) => ReactNode
}) => {
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3 p-8">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-4 w-2/3" />
      </div>
    )
  }
  if (query.isError && query.data === undefined) {
    return (
      <QueryError
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }
  const items = query.data === undefined ? [] : select(query.data)
  if (items.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{emptyTitle}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }
  return <ReleaseTableCard headers={headers}>{items.map(renderRow)}</ReleaseTableCard>
}
