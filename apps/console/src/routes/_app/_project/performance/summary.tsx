import { createFileRoute, Link, stripSearchParams } from "@tanstack/react-router"
import type { TransactionEventSort } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { TransactionEventsPanel } from "#/domains/traces/detail/TransactionEventsPanel.tsx"
import { TransactionOverviewPanel } from "#/domains/traces/detail/TransactionOverviewPanel.tsx"
import { TraceFilterBar, TraceStatusMenu } from "#/domains/traces/list/TraceFilterBar.tsx"
import { traceQueries } from "#/domains/traces/queries.ts"
import {
  parseTransactionSummarySearch,
  tracePagingDeps,
  traceWindowDeps,
  traceWindowFilters,
  type TransactionSummarySearchPatch,
  type TransactionSummaryTab,
} from "#/domains/traces/search.ts"
import {
  TracePage,
  traceTableHandlers,
  useTraceRoute,
  withTraceLoader,
} from "#/routes/_app/_project/-trace-shared.tsx"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { buttonVariants } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"

export const Route = createFileRoute("/_app/_project/performance/summary")({
  validateSearch: parseTransactionSummarySearch,
  search: {
    middlewares: [
      stripSearchParams({
        tab: "overview",
        range: "14d",
        sort: "timestamp",
        direction: "desc",
        offset: 0,
      }),
    ],
  },
  loaderDeps: ({ search }) => ({
    projectId: search.projectId,
    transaction: search.transaction,
    tab: search.tab,
    ...traceWindowDeps(search),
    status: search.status,
    sort: search.sort,
    ...tracePagingDeps(search),
  }),
  loader: ({ context, deps }) =>
    withTraceLoader(context, deps, (projectId, filters) => {
      if (deps.transaction === undefined) return
      prefetch(
        context.queryClient.query(
          traceQueries.transactionStats(projectId, {
            ...filters,
            transaction: deps.transaction,
          }),
        ),
      )
      if (deps.tab === "events") {
        prefetch(
          context.queryClient.query(
            traceQueries.transactionEvents(projectId, {
              ...filters,
              transaction: deps.transaction,
              status: deps.status,
              sort: deps.sort ?? "timestamp",
              direction: deps.direction ?? "desc",
              offset: deps.offset ?? 0,
            }),
          ),
        )
      }
    }),
  head: pageHead("traces:summary.title"),
  component: TransactionSummaryRoute,
})

function TransactionSummaryRoute() {
  const { search, navigate, now, projects, project } = useTraceRoute(Route.id)
  const { t } = useTranslation("traces")
  if (project === undefined) return null
  if (search.transaction === undefined) {
    return (
      <>
        <PageHeader title={t("summary.title")} />
        <div className="flex min-h-0 flex-1 items-center justify-center p-6">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("summary.missing")}</EmptyTitle>
              <EmptyDescription>{t("summary.missingDescription")}</EmptyDescription>
            </EmptyHeader>
            <Link
              to="/performance"
              search={{ projectId: project.projectId }}
              data-slot="button"
              data-variant="outline"
              className={buttonVariants({ variant: "outline" })}
            >
              {t("summary.backToOverview")}
            </Link>
          </Empty>
        </div>
      </>
    )
  }
  const transaction = search.transaction
  const tab: TransactionSummaryTab = search.tab ?? "overview"
  const sort = search.sort ?? "timestamp"
  const direction = search.direction ?? "desc"
  const offset = search.offset ?? 0
  const filters = traceWindowFilters(search, now)
  const patch = (next: TransactionSummarySearchPatch, keepOffset = false) => {
    void navigate({
      search: (prev) =>
        parseTransactionSummarySearch({
          ...prev,
          ...next,
          ...(keepOffset ? {} : { offset: undefined }),
        }),
      replace: true,
      resetScroll: false,
    })
  }
  const tableHandlers = traceTableHandlers<TransactionEventSort>(patch)
  return (
    <TracePage
      projectId={project.projectId}
      crumbs={[t("overview.title")]}
      title={transaction}
      toolbar={
        <Tabs
          value={tab}
          onValueChange={(next: unknown) => {
            if (next === "overview" || next === "events") patch({ tab: next })
          }}
        >
          <TabsList variant="line">
            <TabsTrigger value="overview">{t("summary.tabs.overview")}</TabsTrigger>
            <TabsTrigger value="events">{t("summary.tabs.events")}</TabsTrigger>
          </TabsList>
        </Tabs>
      }
      filters={
        <TraceFilterBar
          projects={projects}
          projectId={project.projectId}
          search={search}
          onChange={(next) => {
            patch(next)
          }}
        >
          {tab === "events" && (
            <TraceStatusMenu
              value={search.status}
              onChange={(status) => {
                patch({ status })
              }}
            />
          )}
        </TraceFilterBar>
      }
    >
      {tab === "overview" ? (
        <TransactionOverviewPanel
          projectId={project.projectId}
          transaction={transaction}
          filters={filters}
        />
      ) : (
        <TransactionEventsPanel
          projectId={project.projectId}
          transaction={transaction}
          filters={filters}
          status={search.status}
          sort={sort}
          direction={direction}
          offset={offset}
          onSort={tableHandlers.onSort}
          onOffsetChange={tableHandlers.onOffsetChange}
        />
      )}
    </TracePage>
  )
}
