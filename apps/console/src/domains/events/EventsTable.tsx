import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@watchpost/ui"
import type { EventSummary } from "#/shared/api/client.ts"
import { formatTime } from "#/shared/lib/time.ts"

export function EventsTable({
  events,
  projectId,
}: {
  readonly events: ReadonlyArray<EventSummary>
  readonly projectId: string
}) {
  const { t, i18n } = useTranslation("events")
  return (
    <Table data-density="compact">
      <TableHeader>
        <TableRow>
          <TableHead>{t("columns.event")}</TableHead>
          <TableHead>{t("columns.issue")}</TableHead>
          <TableHead>{t("columns.level")}</TableHead>
          <TableHead>{t("columns.environment")}</TableHead>
          <TableHead>{t("columns.publishedAt")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => (
          <TableRow key={event.event_id}>
            <TableCell className="max-w-md">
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
            </TableCell>
            <TableCell>
              <Link
                to="/issues/$issueId"
                params={{ issueId: event.issue_id }}
                search={{ projectId }}
                className="font-mono text-xs"
              >
                {event.issue_id.slice(0, 8)}
              </Link>
            </TableCell>
            <TableCell>
              <Badge variant="outline">{event.level ?? event.type}</Badge>
            </TableCell>
            <TableCell>{event.environment ?? "—"}</TableCell>
            <TableCell className="whitespace-nowrap">
              {formatTime(event.timestamp, i18n.language)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
