import type { ComponentProps, ReactNode } from "react"

import { QueryBoundary } from "#/shared/query/QueryState.tsx"

export const RELEASE_CELL = "px-3 py-2 text-left text-sm font-normal"
export const RELEASE_CELL_MUTED = `${RELEASE_CELL} text-muted-foreground`
export const RELEASE_CELL_TOP = `${RELEASE_CELL} align-top`
export const RELEASE_CELL_TOP_MUTED = `${RELEASE_CELL_TOP} text-muted-foreground`

export const ReleaseTableCard = ({
  headers,
  children,
}: {
  readonly headers: readonly string[]
  readonly children: ReactNode
}) => (
  <div className="overflow-hidden rounded-md border bg-card">
    <table className="w-full">
      <thead>
        <tr>
          {headers.map((header) => (
            <th
              key={header}
              className="border-b px-3 py-2 text-left text-xs font-medium text-muted-foreground"
            >
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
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
