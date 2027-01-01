import { Link } from "@tanstack/react-router"
import { createColumnHelper, useTable } from "@tanstack/react-table"
import { useTanStackTableDevtools } from "@tanstack/react-table-devtools"
import type {
  ProjectId,
  SortDirection,
  TransactionEventItem,
  TransactionEventSort,
} from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { formatDurationColumn, isNonFailureStatus } from "#/domains/traces/format.ts"
import { TraceSortHeader } from "#/domains/traces/list/SortHeader.tsx"
import {
  toggleSortDirection,
  TraceDataTable,
  traceTableFeatures,
} from "#/domains/traces/list/TraceDataTable.tsx"
import { formatUtcDateTime } from "#/shared/format.ts"
import { Badge } from "@/components/ui/badge.tsx"

const columnHelper = createColumnHelper<typeof traceTableFeatures, TransactionEventItem>()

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
    onSort(next, toggleSortDirection(sort, direction, next))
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
    key: "transaction-events-table",
    features: traceTableFeatures,
    columns,
    data: items,
    getRowId: (item) => `${item.event_id}\u0000${item.span_id}`,
  })
  useTanStackTableDevtools(table)

  return (
    <TraceDataTable
      table={table}
      isLoading={isLoading}
      isError={isError}
      failedLabel={t("summary.events.failed")}
      retryLabel={t("summary.events.retry")}
      emptyTitle={t("summary.events.empty")}
      emptyDescription={t("summary.events.emptyDescription")}
      {...(onRetry !== undefined ? { onRetry } : {})}
    />
  )
}
