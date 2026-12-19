import type { ComponentProps, ReactNode } from "react"

import { QueryBoundary } from "#/shared/query/QueryState.tsx"
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/index.ts"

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
  readonly query: ComponentProps<typeof QueryBoundary<T>>["query"]
  readonly select: (data: T) => readonly Item[]
  readonly emptyTitle: string
  readonly headers: readonly string[]
  readonly renderRow: (item: Item) => ReactNode
}) => (
  <QueryBoundary
    query={query}
    isEmpty={(data) => select(data).length === 0}
    emptyTitle={emptyTitle}
    emptyDescription=""
  >
    {(data) => <ReleaseTableCard headers={headers}>{select(data).map(renderRow)}</ReleaseTableCard>}
  </QueryBoundary>
)
