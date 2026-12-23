import { IconArrow } from "@sentry/icons/arrow"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { DEFAULT_BREAKDOWN_SLICES, type OrganizationId, type ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { projectSlugMap } from "#/domains/projects/queries.ts"
import { traceQueries } from "#/domains/traces/queries.ts"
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
import { TracePage, useTraceRoute } from "#/routes/_app/_project/-trace-shared.tsx"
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
    scope: search.scope,
    ...traceWindowDeps(search),
    query: search.query,
    op: search.op,
    ...tracePagingDeps(search),
  }),
  loader: ({ context, deps }) => {
    const now = Math.floor(Date.now() / 1000)
    const organizationId = context.project?.organizationId ?? context.organizationId
    if (organizationId !== undefined) {
      prefetch(
        context.queryClient.query(
          traceQueries.organizationList(organizationId, {
            ...traceWindowFilters(deps, now),
            projectId: deps.scope === "all" ? undefined : context.project?.projectId,
            query: deps.query,
            direction: deps.direction ?? "desc",
            offset: deps.offset ?? 0,
          }),
        ),
      )
    }
    return { now }
  },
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
  const projectSlugs = projectSlugMap(projects)
  if (project === undefined) return null
  const direction = search.direction ?? "desc"
  const allProjectsSelected = search.scope === "all"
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
      organizationId={project.organizationId}
      title={t("list.title")}
      filters={
        <TraceFilterBar
          projects={projects}
          projectId={project.projectId}
          allowAllProjects
          allProjectsSelected={allProjectsSelected}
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
      <TracesContent
        organizationId={project.organizationId}
        projectId={project.projectId}
        filterProjectId={allProjectsSelected ? undefined : project.projectId}
        projectSlugs={projectSlugs}
        search={search}
        now={now}
        patch={patch}
      />
    </TracePage>
  )
}

function TracesContent({
  organizationId,
  projectId,
  filterProjectId,
  projectSlugs,
  search,
  now,
  patch,
}: {
  readonly organizationId: OrganizationId
  readonly projectId: ProjectId
  readonly filterProjectId: ProjectId | undefined
  readonly projectSlugs: ReadonlyMap<ProjectId, string>
  readonly search: TracesSearch
  readonly now: number
  readonly patch: (next: TracesSearchPatch, keepOffset?: boolean) => void
}) {
  const filters = traceWindowFilters(search, now)
  const offset = search.offset ?? 0
  const query = useQuery({
    ...traceQueries.organizationList(organizationId, {
      ...filters,
      projectId: filterProjectId,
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
        slices={DEFAULT_BREAKDOWN_SLICES}
        projectId={projectId}
        projectSlugs={projectSlugs}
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
