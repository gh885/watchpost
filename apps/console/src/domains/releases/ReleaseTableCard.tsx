import { IconChevron } from "@sentry/icons/chevron"
import type { UseQueryResult } from "@tanstack/react-query"
import type { ReactNode } from "react"

import { QueryFallback } from "#/shared/query/QueryFeedback.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table.tsx"

export const DisabledFilter = ({ label }: { readonly label: string }) => (
  <Button variant="outline" size="lg" disabled>
    {label}
    <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
  </Button>
)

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

export const ReleaseQueryTable = <Item,>({
  query,
  emptyTitle,
  headers,
  renderRow,
}: {
  readonly query: UseQueryResult<readonly Item[], unknown>
  readonly emptyTitle: string
  readonly headers: readonly string[]
  readonly renderRow: (item: Item) => ReactNode
}) => {
  if (query.data === undefined) return <QueryFallback query={query} />
  const items = query.data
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
