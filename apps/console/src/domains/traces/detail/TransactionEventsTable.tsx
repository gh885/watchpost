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
  TransactionEventItem,
  TransactionEventSort,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import {
  formatDurationColumn,
  formatUtcDateTime,
  isNonFailureStatus,
} from "#/domains/traces/format.ts"
import { TraceSortHeader } from "#/domains/traces/list/SortHeader.tsx"
import { DataTable, dataTableColumnMeta } from "@/components/data-table/data-table.tsx"
import { Badge } from "@/components/ui/badge.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const columnHelper = createColumnHelper<typeof features, TransactionEventItem>()

export function TransactionEventsTable({
  items,
  projectId,
  sort,
  direction,
  isLoading,
  isError,
  onSort,
  onRetry,
}: {
  readonly items: readonly TransactionEventItem[]
  readonly projectId: ProjectId
  readonly sort: TransactionEventSort
  readonly direction: SortDirection
  readonly isLoading: boolean
  readonly isError: boolean
  readonly onSort: (sort: TransactionEventSort, direction: SortDirection) => void
  readonly onRetry?: () => void
}) {
  const { t, i18n } = useTranslation("traces")
  const statusLabel = t("columns.status")
  const toggle = (next: TransactionEventSort) => {
    onSort(next, sort === next && direction === "desc" ? "asc" : "desc")
  }
  const columns = columnHelper.columns([
    columnHelper.display({
      id: "eventId",
      header: t("columns.event"),
      cell: ({ row }) => (
        <Link
          to="/traces/$traceId"
          params={{ traceId: row.original.trace_id }}
          search={{ projectId, spanId: row.original.span_id }}
          className="font-mono text-xs text-link hover:underline"
          title={row.original.event_id}
        >
          {row.original.event_id.slice(0, 8)}
        </Link>
      ),
    }),
    columnHelper.display({
      id: "trace",
      header: t("columns.trace"),
      cell: ({ row }) => (
        <Link
          to="/traces/$traceId"
          params={{ traceId: row.original.trace_id }}
          search={{ projectId, spanId: row.original.span_id }}
          className="font-mono text-xs text-link hover:underline"
          title={row.original.trace_id}
        >
          {row.original.trace_id.slice(0, 8)}
        </Link>
      ),
    }),
    columnHelper.display({
      id: "user",
      header: t("columns.user"),
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {Option.getOrElse(row.original.user_key, () => "—")}
        </span>
      ),
    }),
    columnHelper.display({
      id: "duration",
      meta: { align: "right" },
      header: () => (
        <TraceSortHeader
          label={t("columns.duration")}
          active={sort === "duration"}
          direction={direction}
          onClick={() => {
            toggle("duration")
          }}
        />
      ),
      cell: ({ row }) => (
        <span className="text-sm tabular-nums">
          {formatDurationColumn(row.original.duration_ms, i18n.language)}
        </span>
      ),
    }),
    columnHelper.display({
      id: "status",
      header: statusLabel,
      cell: ({ row }) => {
        const status = Option.getOrUndefined(row.original.status)
        if (status === undefined) return <span className="text-xs text-muted-foreground">—</span>
        return (
          <Badge variant={isNonFailureStatus(status) ? "outline" : "destructive"}>{status}</Badge>
        )
      },
    }),
    columnHelper.display({
      id: "timestamp",
      meta: { align: "right" },
      header: () => (
        <TraceSortHeader
          label={t("columns.timestamp")}
          active={sort === "timestamp"}
          direction={direction}
          onClick={() => {
            toggle("timestamp")
          }}
        />
      ),
      cell: ({ row }) => (
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {formatUtcDateTime(row.original.start_timestamp, i18n.language)}
        </span>
      ),
    }),
    columnHelper.display({
      id: "release",
      header: t("columns.release"),
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {Option.getOrElse(row.original.release, () => "—")}
        </span>
      ),
    }),
    columnHelper.display({
      id: "environment",
      header: t("columns.environment"),
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {Option.getOrElse(row.original.environment, () => "—")}
        </span>
      ),
    }),
  ])

  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (item) => `${item.event_id}\u0000${item.span_id}`,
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
            <span>{t("summary.events.failed")}</span>
            {onRetry !== undefined && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-link hover:underline"
                onClick={onRetry}
              >
                {t("summary.events.retry")}
              </button>
            )}
          </div>
        ) : undefined
      }
      empty={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("summary.events.empty")}</EmptyTitle>
            <EmptyDescription>{t("summary.events.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
