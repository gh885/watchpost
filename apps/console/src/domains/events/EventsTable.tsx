import { Link } from "@tanstack/react-router"
import { Option } from "effect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { EventSummary } from "#/shared/api/client.ts"
import { formatTime } from "#/shared/lib/time.ts"
import { Badge, createDataTableColumnHelper, DataTable } from "@/index.ts"

const helper = createDataTableColumnHelper<EventSummary>()

export function EventsTable({
  events,
  projectId,
}: {
  readonly events: readonly EventSummary[]
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("events")
  const col = <K extends keyof EventSummary>(
    key: K,
    header: string,
    render: (event: EventSummary) => ReactNode,
  ) =>
    helper.accessor(key, { header, enableSorting: false, cell: ({ row }) => render(row.original) })
  const columns = helper.columns([
    col("title", t("columns.event"), (event) => (
      <Link
        to="/events/$eventId"
        params={{ eventId: event.event_id }}
        search={{ projectId }}
        className="flex flex-col gap-1 text-foreground"
      >
        <strong className="truncate font-medium">{event.title}</strong>
        <span className="truncate font-mono text-xs text-muted-foreground">{event.event_id}</span>
      </Link>
    )),
    col("issue_id", t("columns.issue"), (event) => (
      <Link
        to="/issues/$issueId"
        params={{ issueId: event.issue_id }}
        search={{ projectId }}
        className="font-mono text-xs"
      >
        {event.issue_id.slice(0, 8)}
      </Link>
    )),
    col("level", t("columns.level"), (event) => (
      <Badge variant="outline">{Option.getOrElse(event.level, () => event.type)}</Badge>
    )),
    col("environment", t("columns.environment"), (event) =>
      Option.getOrElse(event.environment, () => "—"),
    ),
    col("timestamp", t("columns.publishedAt"), (event) => (
      <span className="whitespace-nowrap">{formatTime(event.timestamp, i18n.language)}</span>
    )),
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
