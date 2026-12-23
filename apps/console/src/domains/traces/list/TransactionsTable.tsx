import { Link } from "@tanstack/react-router"
import {
  columnSizingFeature,
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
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
import { DataTable, dataTableColumnMeta } from "@/components/data-table/data-table.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import { TraceSortHeader } from "./SortHeader.tsx"

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const columnHelper = createColumnHelper<typeof features, TransactionSummaryItem>()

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
    onSort(next, sort === next && direction === "desc" ? "asc" : "desc")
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
    features,
    columns,
    data: items,
    getRowId: (item) => `${item.transaction}\u0000${Option.getOrElse(item.op, () => "")}`,
  })

  return (
    <DataTable
      table={table}
      className="overflow-hidden rounded-md border bg-card"
      density="compact"
      isLoading={isLoading}
      error={
        isError ? (
          <div className="flex items-center gap-2">
            <span>{t("overview.failed")}</span>
            {onRetry !== undefined && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-link hover:underline"
                onClick={onRetry}
              >
                {t("overview.retry")}
              </button>
            )}
          </div>
        ) : undefined
      }
      empty={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("overview.empty")}</EmptyTitle>
            <EmptyDescription>{t("overview.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
