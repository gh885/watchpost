import { IconChevron } from "@sentry/icons/chevron"
import { useInfiniteQuery } from "@tanstack/react-query"
import {
  columnResizingFeature,
  columnSizingFeature,
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
  useTable,
} from "@tanstack/react-table"
import type { EventSummary, IssueId } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { eventQueries, type EventFilters } from "#/domains/events/queries.ts"
import { dateFormat } from "#/shared/lib/format.ts"
import { QueryError, RefetchErrorBanner } from "#/shared/query/QueryFeedback.tsx"
import { Button, DataTable, dataTableColumnMeta } from "@/index.ts"

const UTC_FULL_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
  timeZoneName: "short",
}

const formatUtcTime = (seconds: number, locale: string) =>
  dateFormat(locale, UTC_FULL_DATE_TIME_OPTIONS).format(new Date(seconds * 1000))

const PAGE_SIZE = 50
const EMPTY_EVENTS: readonly EventSummary[] = []
const opt = (value: Option.Option<string>) => Option.getOrElse(value, () => "")

type IssueEventsTableMeta = {
  readonly onSelect: (eventId: string) => void
}

const features = tableFeatures({
  columnSizingFeature,
  columnResizingFeature,
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { basic: sortFn_basic },
  columnMeta: dataTableColumnMeta,
  tableMeta: metaHelper<IssueEventsTableMeta>(),
})

const columnHelper = createColumnHelper<typeof features, EventSummary>()

const textCol = (
  id: string,
  header: string,
  size: number,
  accessor: (event: EventSummary) => string,
) =>
  columnHelper.accessor(accessor, {
    id,
    header,
    size,
    enableSorting: false,
  })

export function IssueEventsTable({
  projectId,
  issueId,
  filters,
  selected,
  onSelect,
}: {
  readonly projectId: string
  readonly issueId: IssueId
  readonly filters: EventFilters
  readonly selected: string | undefined
  readonly onSelect: (eventId: string) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const query = useInfiniteQuery(eventQueries.list(projectId, { ...filters, issueId }))
  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor((event) => event.event_id.slice(0, 8), {
          id: "eventId",
          header: t("detail.events.eventId"),
          size: 100,
          enableSorting: false,
          cell: ({ getValue, row, table }) => (
            <button
              type="button"
              className="cursor-pointer border-0 bg-transparent p-0 text-link"
              onClick={() => {
                table.options.meta?.onSelect(row.original.event_id)
              }}
            >
              {getValue()}
            </button>
          ),
        }),
        columnHelper.accessor("timestamp", {
          id: "timestamp",
          header: t("detail.events.timestamp"),
          size: 220,
          enableSorting: true,
          sortFn: "basic",
          cell: ({ getValue }) => formatUtcTime(getValue(), i18n.language),
        }),
        textCol("title", t("detail.events.title"), 200, (event) => event.title),
        textCol("transaction", t("detail.events.transaction"), 200, (event) =>
          opt(event.transaction),
        ),
        textCol("release", t("detail.events.release"), 150, (event) => opt(event.release)),
        textCol("environment", t("detail.events.environment"), 115, (event) =>
          opt(event.environment),
        ),
        textCol("user", t("detail.events.user"), 150, (event) => opt(event.user_key)),
        textCol("device", t("detail.events.device"), 150, (event) => opt(event.device)),
        textCol("os", t("detail.events.os"), 150, (event) => opt(event.os)),
        textCol("url", t("detail.events.url"), 300, (event) => opt(event.url)),
        textCol("browser", t("detail.events.browser"), 150, (event) => opt(event.browser)),
        textCol("trace", t("detail.events.trace"), 100, (event) => opt(event.trace_id).slice(0, 8)),
      ]),
    [t, i18n.language],
  )

  const table = useTable({
    features,
    columns,
    data: query.data ?? EMPTY_EVENTS,
    getRowId: (event) => event.event_id,
    columnResizeMode: "onChange",
    enableSortingRemoval: false,
    autoResetPageIndex: false,
    meta: { onSelect },
    initialState: {
      sorting: [{ id: "timestamp", desc: true }],
      pagination: { pageIndex: 0, pageSize: PAGE_SIZE },
    },
  })

  const { pageIndex, pageSize } = table.state.pagination
  const rows = table.getRowModel().rows
  const total = table.getRowCount()
  const hasNext = table.getCanNextPage() || query.hasNextPage

  return (
    <section className="mt-3 rounded-md border bg-card">
      <div className="console-issue-detail-events-header grid h-11.25 items-center gap-2 border-b py-2 pr-2 pl-3">
        <h2 className="m-0 text-sm leading-5 font-medium">{t("detail.events.all")}</h2>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span>
            {t("detail.events.showing", {
              start: rows.length === 0 ? 0 : pageIndex * pageSize + 1,
              end: pageIndex * pageSize + rows.length,
              total,
            })}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t("detail.navigation.previous")}
            disabled={!table.getCanPreviousPage()}
            onClick={() => {
              table.previousPage()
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
              if (table.getCanNextPage()) table.nextPage()
              else void query.fetchNextPage()
            }}
          >
            <IconChevron direction="right" aria-hidden="true" size="xs" />
          </Button>
        </div>
      </div>
      {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
      <DataTable
        table={table}
        density="compact"
        fixedLayout
        columnDividers
        isLoading={query.isPending}
        error={
          query.isLoadingError ? (
            <QueryError
              onRetry={() => {
                void query.refetch()
              }}
            />
          ) : undefined
        }
        empty={t("detail.events.empty")}
        isRowSelected={(row) => row.original.event_id === selected}
        getCellTitle={(cell) => {
          if (cell.column.id === "timestamp") {
            return formatUtcTime(cell.row.original.timestamp, i18n.language)
          }
          const raw = cell.getValue()
          return typeof raw === "string" ? raw : undefined
        }}
      />
    </section>
  )
}
