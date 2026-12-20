import { Link } from "@tanstack/react-router"
import {
  columnSizingFeature,
  createColumnHelper,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import type { EventSummary } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { formatTime } from "#/shared/lib/format.ts"
import { Badge, DataTable, dataTableColumnMeta } from "@/index.ts"

const features = tableFeatures({
  columnSizingFeature,
  columnMeta: dataTableColumnMeta,
})

const columnHelper = createColumnHelper<typeof features, EventSummary>()

export function EventsTable({
  events,
  projectId,
}: {
  readonly events: readonly EventSummary[]
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("events")
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("title", {
          header: t("columns.event"),
          cell: ({ row: { original: event } }) => (
            <Link
              to="/events/$eventId"
              params={{ eventId: event.event_id }}
              search={{ projectId }}
              className="flex flex-col gap-1 text-foreground"
            >
              <strong className="truncate font-medium">{event.title}</strong>
              <span className="truncate font-mono text-xs text-muted-foreground">
                {event.event_id}
              </span>
            </Link>
          ),
        }),
        columnHelper.accessor("issue_id", {
          header: t("columns.issue"),
          cell: ({ row: { original: event } }) => (
            <Link
              to="/issues/$issueId"
              params={{ issueId: event.issue_id }}
              search={{ projectId }}
              className="font-mono text-xs"
            >
              {event.issue_id.slice(0, 8)}
            </Link>
          ),
        }),
        columnHelper.accessor("level", {
          header: t("columns.level"),
          cell: ({ row: { original: event } }) => (
            <Badge variant="outline">{Option.getOrElse(event.level, () => event.type)}</Badge>
          ),
        }),
        columnHelper.accessor("environment", {
          header: t("columns.environment"),
          cell: ({ row: { original: event } }) => Option.getOrElse(event.environment, () => "—"),
        }),
        columnHelper.accessor("timestamp", {
          header: t("columns.publishedAt"),
          cell: ({ row: { original: event } }) => formatTime(event.timestamp, i18n.language),
        }),
      ]),
    [t, i18n.language, projectId],
  )

  const table = useTable({
    features,
    columns,
    data: events,
    getRowId: (event) => event.event_id,
  })

  return <DataTable table={table} density="compact" />
}
