import { Link } from "@tanstack/react-router"
import {
  columnSizingFeature,
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import type { SortDirection, TransactionSort, TransactionSummaryItem } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  DataTable,
  dataTableColumnMeta,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/index.ts"

import {
  formatApdex,
  formatDurationColumn,
  formatMisery,
  formatRate,
  formatTpm,
  formatTraceCount,
} from "./format.ts"
import type { TraceRange } from "./search.ts"
import { TraceSortHeader } from "./SortHeader.tsx"

type NumericSortKey = Exclude<TransactionSort, "count" | "avg">

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const columnHelper = createColumnHelper<typeof features, TransactionSummaryItem>()

export type TransactionSummaryLink = (transaction: string) => {
  readonly projectId: string
  readonly transaction: string
  readonly environment?: string
  readonly release?: string
  readonly range?: TraceRange
  readonly start?: number
  readonly end?: number
}

const NUMERIC_COLUMNS: readonly {
  readonly key: NumericSortKey
  readonly field: keyof TransactionSummaryItem
  readonly format: (value: number, locale: string) => string
}[] = [
  { key: "tpm", field: "tpm", format: formatTpm },
  { key: "p50", field: "p50", format: formatDurationColumn },
  { key: "p75", field: "p75", format: formatDurationColumn },
  { key: "p95", field: "p95", format: formatDurationColumn },
  { key: "p99", field: "p99", format: formatDurationColumn },
  { key: "failure_rate", field: "failure_rate", format: formatRate },
  { key: "apdex", field: "apdex", format: formatApdex },
  { key: "users", field: "user_count", format: formatTraceCount },
  { key: "user_misery", field: "user_misery", format: formatMisery },
]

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
  const columns = useMemo(() => {
    const columnLabel = (key: NumericSortKey): string => {
      switch (key) {
        case "tpm":
          return t("columns.tpm")
        case "p50":
          return t("columns.p50")
        case "p75":
          return t("columns.p75")
        case "p95":
          return t("columns.p95")
        case "p99":
          return t("columns.p99")
        case "failure_rate":
          return t("columns.failureRate")
        case "apdex":
          return t("columns.apdex")
        case "users":
          return t("columns.users")
        case "user_misery":
          return t("columns.userMisery")
        default:
          return key satisfies never
      }
    }
    const toggle = (next: TransactionSort) => {
      onSort(next, sort === next && direction === "desc" ? "asc" : "desc")
    }
    const numericColumns = NUMERIC_COLUMNS.map((column) =>
      columnHelper.display({
        id: column.key,
        meta: { align: "right" as const },
        header: () => (
          <TraceSortHeader
            label={columnLabel(column.key)}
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
    return columnHelper.columns([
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
  }, [direction, i18n.language, onSort, sort, summaryLink, t])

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
