import { IconArrow } from "@sentry/icons/arrow"
import { IconChevron } from "@sentry/icons/chevron"
import { useInfiniteQuery } from "@tanstack/react-query"
import { Option } from "effect"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/index.ts"
import { eventsQueryOptions, type EventFilters } from "#/domains/events/queries.ts"
import type { IssueId } from "@watchpost/contract"
import type { EventSummary } from "#/shared/api/client.ts"
import { formatUtcTime } from "#/shared/lib/time.ts"

const PAGE_SIZE = 50

type Column = {
  readonly id: string
  readonly label: string
  readonly width: number
}

export function IssueEventsTable({
  userId,
  projectId,
  issueId,
  filters,
  selected,
  onSelect,
}: {
  readonly userId: Option.Option<string>
  readonly projectId: string
  readonly issueId: IssueId
  readonly filters: EventFilters
  readonly selected: string | undefined
  readonly onSelect: (eventId: string) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const [descending, setDescending] = useState(true)
  const [page, setPage] = useState(0)
  const query = useInfiniteQuery(eventsQueryOptions(userId, projectId, { ...filters, issueId }))
  const events = useMemo(() => query.data ?? [], [query.data])
  const columns: readonly Column[] = useMemo(
    () => [
      { id: "eventId", label: t("detail.events.eventId"), width: 100 },
      { id: "timestamp", label: t("detail.events.timestamp"), width: 220 },
      { id: "title", label: t("detail.events.title"), width: 200 },
      { id: "transaction", label: t("detail.events.transaction"), width: 200 },
      { id: "release", label: t("detail.events.release"), width: 150 },
      { id: "environment", label: t("detail.events.environment"), width: 115 },
      { id: "user", label: t("detail.events.user"), width: 150 },
      { id: "device", label: t("detail.events.device"), width: 150 },
      { id: "os", label: t("detail.events.os"), width: 150 },
      { id: "url", label: t("detail.events.url"), width: 300 },
      { id: "browser", label: t("detail.events.browser"), width: 150 },
      { id: "trace", label: t("detail.events.trace"), width: 100 },
    ],
    [t],
  )
  const sorted = useMemo(
    () =>
      events.toSorted((left, right) =>
        descending ? right.timestamp - left.timestamp : left.timestamp - right.timestamp,
      ),
    [events, descending],
  )
  const tableWidth = columns.reduce((total, column) => total + column.width, 0)
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const pageIndex = Math.min(page, pageCount - 1)
  const rows = sorted.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
  const hasNext = pageIndex + 1 < pageCount || query.hasNextPage

  function readCell(event: EventSummary, column: Column): string {
    if (column.id === "eventId") return event.event_id.slice(0, 8)
    if (column.id === "timestamp") return formatUtcTime(event.timestamp, i18n.language)
    if (column.id === "title") return event.title
    if (column.id === "transaction") return Option.getOrElse(event.transaction, () => "")
    if (column.id === "release") return Option.getOrElse(event.release, () => "")
    if (column.id === "environment") return Option.getOrElse(event.environment, () => "")
    if (column.id === "user") return Option.getOrElse(event.user_key, () => "")
    if (column.id === "device") return Option.getOrElse(event.device, () => "")
    if (column.id === "os") return Option.getOrElse(event.os, () => "")
    if (column.id === "url") return Option.getOrElse(event.url, () => "")
    if (column.id === "browser") return Option.getOrElse(event.browser, () => "")
    if (column.id === "trace") return Option.getOrElse(event.trace_id, () => "").slice(0, 8)
    return Option.getOrElse(event.level, () => event.type)
  }

  return (
    <section className="console-issue-detail-events">
      <div className="console-issue-detail-events-header">
        <h2 className="console-issue-detail-events-title">{t("detail.events.all")}</h2>
        <div className="console-issue-detail-events-meta">
          <span>
            {t("detail.events.showing", {
              start: rows.length === 0 ? 0 : pageIndex * PAGE_SIZE + 1,
              end: pageIndex * PAGE_SIZE + rows.length,
              total: sorted.length,
            })}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("detail.navigation.previous")}
            disabled={pageIndex === 0}
            onClick={() => {
              setPage(pageIndex - 1)
            }}
          >
            <IconChevron direction="left" aria-hidden="true" size="xs" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("detail.navigation.next")}
            disabled={!hasNext || query.isFetchingNextPage}
            onClick={() => {
              if (pageIndex + 1 < pageCount) {
                setPage(pageIndex + 1)
                return
              }
              void query.fetchNextPage()
            }}
          >
            <IconChevron direction="right" aria-hidden="true" size="xs" />
          </Button>
        </div>
      </div>
      <div className="console-issue-detail-events-scroll">
        <table className="console-issue-detail-events-table" style={{ width: `${tableWidth}px` }}>
          <colgroup>
            {columns.map((column) => (
              <col key={column.id} style={{ width: `${column.width}px` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  aria-sort={
                    column.id === "timestamp"
                      ? descending
                        ? "descending"
                        : "ascending"
                      : undefined
                  }
                >
                  {column.id === "timestamp" ? (
                    <button
                      type="button"
                      className="console-issue-detail-events-sort"
                      onClick={() => {
                        setDescending(!descending)
                      }}
                    >
                      {column.label}
                      <IconArrow
                        aria-hidden="true"
                        direction={descending ? "down" : "up"}
                        size="xs"
                      />
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((event) => (
              <tr key={event.event_id} data-selected={event.event_id === selected}>
                {columns.map((column) => (
                  <td key={column.id} title={readCell(event, column)}>
                    {column.id === "eventId" ? (
                      <button
                        type="button"
                        className="console-issue-detail-events-link"
                        onClick={() => {
                          onSelect(event.event_id)
                        }}
                      >
                        {readCell(event, column)}
                      </button>
                    ) : (
                      readCell(event, column)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {query.isPending ? (
        <p className="console-issue-detail-events-status">{t("detail.events.loading")}</p>
      ) : rows.length === 0 ? (
        <p className="console-issue-detail-events-status">{t("detail.events.empty")}</p>
      ) : null}
    </section>
  )
}
