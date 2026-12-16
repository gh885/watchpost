import { IconArrow } from "@sentry/icons/arrow"
import { IconChevron } from "@sentry/icons/chevron"
import { useInfiniteQuery } from "@tanstack/react-query"
import type { IssueId } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { eventsQueryOptions, type EventFilters } from "#/domains/events/queries.ts"
import type { EventSummary } from "#/shared/api/client.ts"
import { formatUtcTime } from "#/shared/lib/time.ts"
import { Button } from "@/index.ts"

const PAGE_SIZE = 50
const opt = (value: Option.Option<string>) => Option.getOrElse(value, () => "")

type Column = {
  readonly id: string
  readonly label: string
  readonly width: number
  readonly value: (event: EventSummary) => string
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
  const columns: readonly Column[] = useMemo(
    () => [
      {
        id: "eventId",
        label: t("detail.events.eventId"),
        width: 100,
        value: (event) => event.event_id.slice(0, 8),
      },
      {
        id: "timestamp",
        label: t("detail.events.timestamp"),
        width: 220,
        value: (event) => formatUtcTime(event.timestamp, i18n.language),
      },
      { id: "title", label: t("detail.events.title"), width: 200, value: (event) => event.title },
      {
        id: "transaction",
        label: t("detail.events.transaction"),
        width: 200,
        value: (event) => opt(event.transaction),
      },
      {
        id: "release",
        label: t("detail.events.release"),
        width: 150,
        value: (event) => opt(event.release),
      },
      {
        id: "environment",
        label: t("detail.events.environment"),
        width: 115,
        value: (event) => opt(event.environment),
      },
      {
        id: "user",
        label: t("detail.events.user"),
        width: 150,
        value: (event) => opt(event.user_key),
      },
      {
        id: "device",
        label: t("detail.events.device"),
        width: 150,
        value: (event) => opt(event.device),
      },
      { id: "os", label: t("detail.events.os"), width: 150, value: (event) => opt(event.os) },
      { id: "url", label: t("detail.events.url"), width: 300, value: (event) => opt(event.url) },
      {
        id: "browser",
        label: t("detail.events.browser"),
        width: 150,
        value: (event) => opt(event.browser),
      },
      {
        id: "trace",
        label: t("detail.events.trace"),
        width: 100,
        value: (event) => opt(event.trace_id).slice(0, 8),
      },
    ],
    [t, i18n.language],
  )
  const sorted = useMemo(
    () =>
      (query.data ?? []).toSorted((a, b) =>
        descending ? b.timestamp - a.timestamp : a.timestamp - b.timestamp,
      ),
    [query.data, descending],
  )
  const tableWidth = columns.reduce((total, column) => total + column.width, 0)
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const pageIndex = Math.min(page, pageCount - 1)
  const rows = sorted.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
  const hasNext = pageIndex + 1 < pageCount || query.hasNextPage

  return (
    <section className="mt-3 rounded-md border bg-background">
      <div className="console-issue-detail-events-header grid h-11.25 items-center gap-2 rounded-b-md py-2 pr-2 pl-3">
        <h2 className="m-0 text-sm leading-5 font-medium">{t("detail.events.all")}</h2>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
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
              if (pageIndex + 1 < pageCount) setPage(pageIndex + 1)
              else void query.fetchNextPage()
            }}
          >
            <IconChevron direction="right" aria-hidden="true" size="xs" />
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto overscroll-x-contain">
        <table
          className="console-issue-detail-events-table min-w-full table-fixed"
          style={{ width: `${tableWidth}px` }}
        >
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
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent text-foreground"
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
                {columns.map((column) => {
                  const text = column.value(event)
                  return (
                    <td key={column.id} title={text}>
                      {column.id === "eventId" ? (
                        <button
                          type="button"
                          className="cursor-pointer border-0 bg-transparent text-link"
                          onClick={() => {
                            onSelect(event.event_id)
                          }}
                        >
                          {text}
                        </button>
                      ) : (
                        text
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(query.isPending || rows.length === 0) && (
        <p className="m-0 p-4 text-center text-muted-foreground">
          {query.isPending ? t("detail.events.loading") : t("detail.events.empty")}
        </p>
      )}
    </section>
  )
}
