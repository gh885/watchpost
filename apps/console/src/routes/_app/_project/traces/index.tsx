import { IconArrow } from "@sentry/icons/arrow"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { traceQueries, TRACE_BREAKDOWN_SLICES } from "#/domains/traces/queries.ts"
import {
  parseTracesSearch,
  tracePagingDeps,
  traceWindowDeps,
  traceWindowFilters,
  type TracesSearch,
  type TracesSearchPatch,
} from "#/domains/traces/search.ts"
import { TraceFilterBar, TraceSearchField } from "#/domains/traces/TraceFilterBar.tsx"
import { TracePagination } from "#/domains/traces/TracePagination.tsx"
import { TracesTable } from "#/domains/traces/TracesTable.tsx"
import { TracePage, useTraceRoute, withTraceLoader } from "#/routes/_app/_project/-trace-shared.tsx"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead } from "#/shared/router/route.ts"
import { Button } from "@/index.ts"

export const Route = createFileRoute("/_app/_project/traces/")({
  staticData: { section: "performance" },
  validateSearch: parseTracesSearch,
  search: {
    middlewares: [stripSearchParams({ range: "14d", direction: "desc", offset: 0 })],
  },
  loaderDeps: ({ search }) => ({
    projectId: search.projectId,
    ...traceWindowDeps(search),
    query: search.query,
    op: search.op,
    ...tracePagingDeps(search),
  }),
  loader: ({ context, deps }) =>
    withTraceLoader(context, deps, (projectId, filters) => {
      prefetch(
        context.queryClient.query(
          traceQueries.list(projectId, {
            ...filters,
            query: deps.query,
            direction: deps.direction ?? "desc",
            offset: deps.offset ?? 0,
          }),
        ),
      )
    }),
  head: pageHead("traces:list.title"),
  component: TracesRoute,
})

function TracesRoute() {
  const { search, navigate, now, projects, project } = useTraceRoute(
    Route.useSearch(),
    Route.useNavigate(),
    Route.useLoaderData().now,
  )
  const { t } = useTranslation("traces")
  if (project === undefined) return null
  const direction = search.direction ?? "desc"
  const patch = (next: TracesSearchPatch, keepOffset = false) => {
    void navigate({
      search: (prev) =>
        parseTracesSearch({
          ...prev,
          ...next,
          ...(keepOffset ? {} : { offset: undefined }),
        }),
      replace: true,
      resetScroll: false,
    })
  }

  return (
    <TracePage
      projectId={project.projectId}
      title={t("list.title")}
      filters={
        <TraceFilterBar
          projects={projects}
          projectId={project.projectId}
          search={search}
          showOp
          onChange={(next) => {
            patch(next)
          }}
        >
          <TraceSearchField
            placeholder={t("list.searchPlaceholder")}
            value={search.query}
            onChange={(query) => {
              patch({ query })
            }}
          />
          <Button
            variant="outline"
            size="lg"
            onClick={() => {
              patch({ direction: direction === "desc" ? "asc" : "desc" })
            }}
          >
            <IconArrow
              aria-hidden="true"
              direction={direction === "desc" ? "down" : "up"}
              size="xs"
            />
            {direction === "desc" ? t("list.newest") : t("list.oldest")}
          </Button>
        </TraceFilterBar>
      }
    >
      <TracesContent projectId={project.projectId} search={search} now={now} patch={patch} />
    </TracePage>
  )
}

function TracesContent({
  projectId,
  search,
  now,
  patch,
}: {
  readonly projectId: string
  readonly search: TracesSearch
  readonly now: number
  readonly patch: (next: TracesSearchPatch, keepOffset?: boolean) => void
}) {
  const filters = traceWindowFilters(search, now)
  const offset = search.offset ?? 0
  const query = useQuery({
    ...traceQueries.list(projectId, {
      ...filters,
      query: search.query,
      direction: search.direction ?? "desc",
      offset,
    }),
    placeholderData: keepPreviousData,
  })
  const items = query.data?.traces ?? []
  return (
    <>
      <TracesTable
        items={items}
        slices={TRACE_BREAKDOWN_SLICES}
        projectId={projectId}
        isLoading={query.isPending}
        isError={query.isError}
        onRetry={() => {
          void query.refetch()
        }}
      />
      <TracePagination
        offset={offset}
        itemCount={items.length}
        hasNext={Option.isSome(query.data?.nextOffset ?? Option.none())}
        busy={query.isFetching}
        onOffsetChange={(next) => {
          patch({ offset: next === 0 ? undefined : next }, true)
        }}
      />
    </>
  )
}
