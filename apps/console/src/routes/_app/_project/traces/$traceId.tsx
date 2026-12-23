import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { OrganizationId, ProjectId, SpanId, TraceId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { projectSlugMap, useProjects } from "#/domains/projects/queries.ts"
import { TraceView } from "#/domains/traces/detail/TraceView.tsx"
import { traceQueries } from "#/domains/traces/queries.ts"
import { parseTraceDetailSearch } from "#/domains/traces/search.ts"
import { parseTraceId } from "#/shared/api/ids.ts"
import { pageHead, queryOrNotFound } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"

export const Route = createFileRoute("/_app/_project/traces/$traceId")({
  params: {
    parse: ({ traceId }) => {
      const parsed = parseTraceId(traceId)
      return parsed === false ? false : { traceId: parsed }
    },
  },
  staticData: { section: "performance" },
  validateSearch: parseTraceDetailSearch,
  loader: async ({ context, params }) => {
    const organizationId = context.project?.organizationId ?? context.organizationId
    if (organizationId === undefined) return
    await queryOrNotFound(
      context.queryClient.query(traceQueries.organizationDetail(organizationId, params.traceId)),
    )
  },
  head: pageHead("traces:title"),
  component: TraceDetailRoute,
})

function TraceDetailRoute() {
  const { traceId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t } = useTranslation("traces")
  const projects = useProjects(search.projectId)
  const projectSlugs = projectSlugMap(projects.projects)
  if (projects.project === undefined) return null
  const project = projects.project
  return (
    <>
      <PageHeader crumbs={[t("list.title")]} title={traceId} />
      <div
        data-scroll-restoration-id="console-scroll"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4"
      >
        <TraceDetailContent
          organizationId={project.organizationId}
          projectId={project.projectId}
          projectSlug={project.slug}
          projectSlugs={projectSlugs}
          traceId={traceId}
          selectedSpanId={search.spanId}
          onSelectSpan={(spanId) => {
            void navigate({
              search: (prev) => parseTraceDetailSearch({ ...prev, spanId }),
              replace: true,
              resetScroll: false,
            })
          }}
        />
      </div>
    </>
  )
}

function TraceDetailContent({
  organizationId,
  projectId,
  projectSlug,
  projectSlugs,
  traceId,
  selectedSpanId,
  onSelectSpan,
}: {
  readonly organizationId: OrganizationId
  readonly projectId: ProjectId
  readonly projectSlug: string
  readonly projectSlugs: ReadonlyMap<ProjectId, string>
  readonly traceId: TraceId
  readonly selectedSpanId: SpanId | undefined
  readonly onSelectSpan: (spanId: SpanId | undefined) => void
}) {
  const { data } = useSuspenseQuery(traceQueries.organizationDetail(organizationId, traceId))
  return (
    <TraceView
      trace={data}
      traceId={traceId}
      projectId={projectId}
      projectSlug={projectSlug}
      projectSlugs={projectSlugs}
      selectedSpanId={selectedSpanId}
      onSelectSpan={onSelectSpan}
    />
  )
}
