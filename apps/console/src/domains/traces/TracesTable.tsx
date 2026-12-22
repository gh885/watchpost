import { IconWarning } from "@sentry/icons/warning"
import { Link } from "@tanstack/react-router"
import {
  columnSizingFeature,
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import type { TraceBreakdown, TraceSummaryItem } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  Badge,
  DataTable,
  dataTableColumnMeta,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/index.ts"

import { formatDurationColumn, formatTraceCount, formatUtcDateTime } from "./format.ts"
import { spanBarColor } from "./palette.ts"

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const columnHelper = createColumnHelper<typeof features, TraceSummaryItem>()

const NON_FAILURE_STATUSES = new Set(["ok", "cancelled", "unknown"])

function TraceBreakdownBar({
  breakdowns,
  slices,
}: {
  readonly breakdowns: readonly TraceBreakdown[]
  readonly slices: number
}) {
  const roots = breakdowns.filter((slice) => slice.is_root)
  const spans = breakdowns
    .filter((slice) => !slice.is_root)
    .toSorted((left, right) => left.slice_start - right.slice_start)
  const percent = (value: number) => Math.max(0, Math.min(100, (value / slices) * 100))
  return (
    <div
      className="relative h-2 w-full min-w-20 overflow-hidden rounded-xs bg-neutral-muted"
      aria-hidden="true"
    >
      {roots.map((slice, index) => (
        <span
          key={`root-${index}`}
          className="absolute inset-y-0 rounded-xs border border-border-strong bg-card"
          style={{
            left: `${percent(slice.slice_start)}%`,
            width: `${Math.max(percent(slice.slice_end - slice.slice_start), 1)}%`,
          }}
        />
      ))}
      {spans.map((slice, index) => (
        <span
          key={`span-${index}`}
          className="absolute inset-y-0"
          style={{
            left: `${percent(slice.slice_start)}%`,
            width: `${Math.max(percent(slice.slice_end - slice.slice_start), 1)}%`,
            backgroundColor: spanBarColor(slice.op),
          }}
        />
      ))}
    </div>
  )
}

function TraceName({ trace }: { readonly trace: TraceSummaryItem }) {
  const name = Option.getOrElse(trace.name, () => trace.trace_id)
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="truncate text-sm font-medium text-foreground" title={name}>
        {name}
      </span>
      <span className="truncate font-mono text-xs text-muted-foreground" title={trace.trace_id}>
        {trace.trace_id}
      </span>
    </div>
  )
}

function TraceStatus({ trace }: { readonly trace: TraceSummaryItem }) {
  const status = Option.getOrUndefined(trace.status)
  if (status === undefined) return null
  const failed = !NON_FAILURE_STATUSES.has(status)
  return (
    <Badge variant={failed ? "destructive" : "outline"} className="ml-1.5">
      {status}
    </Badge>
  )
}

export function TracesTable({
  items,
  slices,
  projectId,
  projectSlugs,
  isLoading,
  isError,
  onRetry,
}: {
  readonly items: readonly TraceSummaryItem[]
  readonly slices: number
  readonly projectId: string
  readonly projectSlugs?: ReadonlyMap<string, string> | undefined
  readonly isLoading: boolean
  readonly isError: boolean
  readonly onRetry?: () => void
}) {
  const { t, i18n } = useTranslation("traces")
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.display({
          id: "trace",
          meta: { flexible: true },
          header: t("columns.trace"),
          cell: ({ row }) => {
            const trace = row.original
            return (
              <Link
                to="/traces/$traceId"
                params={{ traceId: trace.trace_id }}
                search={{ projectId }}
                className="flex min-w-0 items-center"
              >
                <TraceName trace={trace} />
                <TraceStatus trace={trace} />
              </Link>
            )
          },
        }),
        columnHelper.display({
          id: "projects",
          header: t("columns.projects"),
          cell: ({ row }) => (
            <div className="flex flex-wrap items-center gap-1">
              {row.original.projects.map((id) => (
                <Badge key={id} variant="outline">
                  {projectSlugs?.get(id) ?? id}
                </Badge>
              ))}
            </div>
          ),
        }),
        columnHelper.display({
          id: "duration",
          header: t("columns.duration"),
          cell: ({ row }) => (
            <div className="flex w-40 flex-col gap-1.5">
              <span className="text-xs tabular-nums text-foreground">
                {formatDurationColumn(row.original.duration_ms, i18n.language)}
              </span>
              <TraceBreakdownBar breakdowns={row.original.breakdowns} slices={slices} />
            </div>
          ),
        }),
        columnHelper.display({
          id: "spans",
          meta: { align: "right" },
          header: t("columns.spans"),
          cell: ({ row }) => (
            <span className="text-sm tabular-nums">
              {formatTraceCount(row.original.span_count, i18n.language)}
            </span>
          ),
        }),
        columnHelper.display({
          id: "errors",
          meta: { align: "right" },
          header: t("columns.errors"),
          cell: ({ row }) =>
            row.original.error_count > 0 ? (
              <span className="inline-flex items-center gap-1 text-sm text-destructive tabular-nums">
                <IconWarning aria-hidden="true" size="xs" />
                {formatTraceCount(row.original.error_count, i18n.language)}
              </span>
            ) : (
              <span className="text-sm text-muted-foreground tabular-nums">0</span>
            ),
        }),
        columnHelper.display({
          id: "timestamp",
          header: t("columns.timestamp"),
          cell: ({ row }) => (
            <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {formatUtcDateTime(row.original.start_timestamp, i18n.language)}
            </span>
          ),
        }),
      ]),
    [i18n.language, projectId, projectSlugs, slices, t],
  )

  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (item) => item.trace_id,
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
            <span>{t("list.failed")}</span>
            {onRetry !== undefined && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 text-link hover:underline"
                onClick={onRetry}
              >
                {t("list.retry")}
              </button>
            )}
          </div>
        ) : undefined
      }
      empty={
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("list.empty")}</EmptyTitle>
            <EmptyDescription>{t("list.emptyDescription")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    />
  )
}
