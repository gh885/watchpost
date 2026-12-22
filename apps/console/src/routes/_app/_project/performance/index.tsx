import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import type { ProjectId, SortDirection, TransactionSort } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { PerformanceWidgets } from "#/domains/traces/PerformanceWidgets.tsx"
import { traceQueries } from "#/domains/traces/queries.ts"
import {
  parsePerformanceSearch,
  tracePagingDeps,
  traceWindowDeps,
  traceWindowFilters,
  type PerformanceSearchPatch,
} from "#/domains/traces/search.ts"
import { TraceFilterBar, TraceSearchField } from "#/domains/traces/TraceFilterBar.tsx"
import { TracePagination } from "#/domains/traces/TracePagination.tsx"
import {
  TransactionsTable,
  type TransactionSummaryLink,
} from "#/domains/traces/TransactionsTable.tsx"
import {
  TracePage,
  traceTableHandlers,
  useTraceRoute,
  withTraceLoader,
} from "#/routes/_app/_project/-trace-shared.tsx"
import { compact } from "#/shared/lib/object.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { QueryError } from "#/shared/query/QueryFeedback.tsx"
import { pageHead } from "#/shared/router/route.ts"
import { Skeleton } from "@/index.ts"

export const Route = createFileRoute("/_app/_project/performance/")({
  validateSearch: parsePerformanceSearch,
  search: {
    middlewares: [stripSearchParams({ range: "14d", sort: "count", direction: "desc", offset: 0 })],
  },
  loaderDeps: ({ search }) => ({
    projectId: search.projectId,
    ...traceWindowDeps(search),
    query: search.query,
    op: search.op,
    sort: search.sort,
    ...tracePagingDeps(search),
  }),
  loader: ({ context, deps }) =>
    withTraceLoader(context, deps, (projectId, filters) => {
      prefetch(
        context.queryClient.query(
          traceQueries.transactions(projectId, {
            ...filters,
            query: deps.query,
            sort: deps.sort ?? "count",
            direction: deps.direction ?? "desc",
            offset: deps.offset ?? 0,
          }),
        ),
      )
      prefetch(context.queryClient.query(traceQueries.transactionStats(projectId, filters)))
    }),
  head: pageHead("traces:overview.title"),
  component: PerformanceOverviewRoute,
})

function PerformanceOverviewRoute() {
  const { search, navigate, now, projects, project } = useTraceRoute(
    Route.useSearch(),
    Route.useNavigate(),
    Route.useLoaderData().now,
  )
  const { t } = useTranslation("traces")
  if (project === undefined) return null
  const filters = traceWindowFilters(search, now)
  const sort = search.sort ?? "count"
  const direction = search.direction ?? "desc"
  const offset = search.offset ?? 0
  const patch = (next: PerformanceSearchPatch, keepOffset = false) => {
    void navigate({
      search: (prev) =>
        parsePerformanceSearch({
          ...prev,
          ...next,
          ...(keepOffset ? {} : { offset: undefined }),
        }),
      replace: true,
      resetScroll: false,
    })
  }
  const tableHandlers = traceTableHandlers<TransactionSort>(patch)
  const summaryLink: TransactionSummaryLink = (transaction) =>
    compact({
      projectId: project.projectId,
      transaction,
      environment: search.environment,
      release: search.release,
      range: search.range,
      start: search.start,
      end: search.end,
    })

  return (
    <TracePage
      projectId={project.projectId}
      title={t("overview.title")}
      filters={
        <TraceFilterBar
          projects={projects}
          projectId={project.projectId}
          search={search}
          onChange={(next) => {
            patch(next)
          }}
        >
          <TraceSearchField
            placeholder={t("overview.searchPlaceholder")}
            value={search.query}
            onChange={(query) => {
              patch({ query })
            }}
          />
        </TraceFilterBar>
      }
    >
      <OverviewContent
        projectId={project.projectId}
        filters={filters}
        query={search.query}
        sort={sort}
        direction={direction}
        offset={offset}
        summaryLink={summaryLink}
        onSort={tableHandlers.onSort}
        onOffsetChange={tableHandlers.onOffsetChange}
      />
    </TracePage>
  )
}

function OverviewContent({
  projectId,
  filters,
  query,
  sort,
  direction,
  offset,
  summaryLink,
  onSort,
  onOffsetChange,
}: {
  readonly projectId: ProjectId
  readonly filters: {
    readonly environment?: string | undefined
    readonly release?: string | undefined
    readonly op?: string | undefined
    readonly start: number
    readonly end: number
  }
  readonly query: string | undefined
  readonly sort: TransactionSort
  readonly direction: SortDirection
  readonly offset: number
  readonly summaryLink: TransactionSummaryLink
  readonly onSort: (sort: TransactionSort, direction: SortDirection) => void
  readonly onOffsetChange: (offset: number) => void
}) {
  const stats = useQuery(traceQueries.transactionStats(projectId, filters))
  const transactions = useQuery({
    ...traceQueries.transactions(projectId, {
      ...filters,
      query,
      sort,
      direction,
      offset,
    }),
    placeholderData: keepPreviousData,
  })
  const items = transactions.data?.transactions ?? []
  return (
    <>
      {stats.data === undefined ? (
        stats.isError ? (
          <QueryError
            onRetry={() => {
              void stats.refetch()
            }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-44 w-full" />
            ))}
          </div>
        )
      ) : (
        <PerformanceWidgets stats={stats.data} />
      )}
      <TransactionsTable
        items={items}
        isLoading={transactions.isPending}
        isError={transactions.isError}
        sort={sort}
        direction={direction}
        summaryLink={summaryLink}
        onSort={onSort}
        onRetry={() => {
          void transactions.refetch()
        }}
      />
      <TracePagination
        offset={offset}
        itemCount={items.length}
        hasNext={Option.isSome(transactions.data?.nextOffset ?? Option.none())}
        busy={transactions.isFetching}
        onOffsetChange={onOffsetChange}
      />
    </>
  )
}
