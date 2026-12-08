import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Option } from "effect"

import { Badge, createDataTableColumnHelper, DataTable } from "@watchpost/ui"

import type { EventSummary } from "#/shared/api/client.ts"
import { formatTime } from "#/shared/lib/time.ts"

const helper = createDataTableColumnHelper<EventSummary>()

export function EventsTable({
  events,
  projectId,
}: {
  readonly events: readonly EventSummary[]
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("events")
  const columns = helper.columns([
    helper.accessor("title", {
      header: t("columns.event"),
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          to="/events/$eventId"
          params={{ eventId: row.original.event_id }}
          search={{ projectId }}
          className="flex flex-col gap-1 text-foreground"
        >
          <strong className="truncate font-medium">{row.original.title}</strong>
          <span className="truncate font-mono text-xs text-muted-foreground">
            {row.original.event_id}
          </span>
        </Link>
      ),
    }),
    helper.accessor("issue_id", {
      header: t("columns.issue"),
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          to="/issues/$issueId"
          params={{ issueId: row.original.issue_id }}
          search={{ projectId }}
          className="font-mono text-xs"
        >
          {row.original.issue_id.slice(0, 8)}
        </Link>
      ),
    }),
    helper.accessor("level", {
      header: t("columns.level"),
      enableSorting: false,
      cell: ({ row }) => (
        <Badge variant="outline">
          {Option.getOrElse(row.original.level, () => row.original.type)}
        </Badge>
      ),
    }),
    helper.accessor("environment", {
      header: t("columns.environment"),
      enableSorting: false,
      cell: ({ row }) => Option.getOrElse(row.original.environment, () => "—"),
    }),
    helper.accessor("timestamp", {
      header: t("columns.publishedAt"),
      enableSorting: false,
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {formatTime(row.original.timestamp, i18n.language)}
        </span>
      ),
    }),
  ])
  return (
    <DataTable
      columns={columns}
      data={events}
      getRowId={(row) => row.event_id}
      manualPagination
      density="compact"
    />
  )
}
