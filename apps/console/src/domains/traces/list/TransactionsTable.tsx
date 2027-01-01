import { Link } from "@tanstack/react-router"
import { createColumnHelper, useTable } from "@tanstack/react-table"
import { useTanStackTableDevtools } from "@tanstack/react-table-devtools"
import type {
  ProjectId,
  SortDirection,
  TransactionSort,
  TransactionSummaryItem,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import type { TraceRange } from "#/domains/traces/search.ts"
import { NUMERIC_COLUMNS, transactionColumnLabel } from "#/domains/traces/transaction-columns.ts"

import { TraceSortHeader } from "./SortHeader.tsx"
import { toggleSortDirection, TraceDataTable, traceTableFeatures } from "./TraceDataTable.tsx"

const columnHelper = createColumnHelper<typeof traceTableFeatures, TransactionSummaryItem>()

export type TransactionSummaryLink = (transaction: string) => {
  readonly projectId: ProjectId
  readonly transaction: string
  readonly environment?: string
  readonly release?: string
  readonly range?: TraceRange
  readonly start?: number
  readonly end?: number
}

export function TransactionsTable({
  items,
  isLoading,
  isError,
  sort,
  direction,
  summaryLink,
  onSort,
  onRetry,
}: {
  readonly items: readonly TransactionSummaryItem[]
  readonly isLoading: boolean
  readonly isError: boolean
  readonly sort: TransactionSort
  readonly direction: SortDirection
  readonly summaryLink: TransactionSummaryLink
  readonly onSort: (sort: TransactionSort, direction: SortDirection) => void
  readonly onRetry?: () => void
}) {
  const { t, i18n } = useTranslation("traces")
  const toggle = (next: TransactionSort) => {
    onSort(next, toggleSortDirection(sort, direction, next))
  }
  const numericColumns = NUMERIC_COLUMNS.map((column) =>
    columnHelper.display({
      id: column.key,
      meta: { align: "right" as const },
      header: () => (
        <TraceSortHeader
          label={transactionColumnLabel(t, column.key)}
          active={sort === column.key}
          direction={direction}
          onClick={() => {
            toggle(column.key)
          }}
        />
      ),
      cell: ({ row }) => {
        const value = row.original[column.field]
        return (
          <span className="text-sm tabular-nums">
            {typeof value === "number" ? column.format(value, i18n.language) : "—"}
          </span>
        )
      },
    }),
  )
  const columns = columnHelper.columns([
    columnHelper.display({
      id: "transaction",
      meta: { flexible: true },
      header: () => (
        <TraceSortHeader
          label={t("columns.transaction")}
          active={sort === "count"}
          direction={direction}
          onClick={() => {
            toggle("count")
          }}
        />
      ),
      cell: ({ row }) => {
        const transaction = row.original
        return (
          <Link
            to="/performance/summary"
            search={summaryLink(transaction.transaction)}
            className="block w-fit max-w-full truncate text-sm font-medium text-foreground hover:underline"
            title={transaction.transaction}
          >
            {transaction.transaction}
          </Link>
        )
      },
    }),
    columnHelper.display({
      id: "op",
      header: t("columns.operation"),
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {Option.getOrElse(row.original.op, () => "—")}
        </span>
      ),
    }),
    ...numericColumns,
  ])

  const table = useTable({
    key: "transactions-table",
    features: traceTableFeatures,
    columns,
    data: items,
    getRowId: (item) => `${item.transaction}\u0000${Option.getOrElse(item.op, () => "")}`,
  })
  useTanStackTableDevtools(table)

  return (
    <TraceDataTable
      table={table}
      isLoading={isLoading}
      isError={isError}
      failedLabel={t("overview.failed")}
      retryLabel={t("overview.retry")}
      emptyTitle={t("overview.empty")}
      emptyDescription={t("overview.emptyDescription")}
      {...(onRetry !== undefined ? { onRetry } : {})}
    />
  )
}
