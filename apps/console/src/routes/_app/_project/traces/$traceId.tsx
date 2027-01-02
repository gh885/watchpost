import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import type { OrganizationId, ProjectId, TraceId, TraceSpan } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { projectSlugMap, useProjects } from "#/domains/projects/queries.ts"
import { TraceView } from "#/domains/traces/detail/TraceView.tsx"
import { traceQueries } from "#/domains/traces/queries.ts"
import { parseTraceDetailSearch, traceSpanSearch } from "#/domains/traces/search.ts"
import { spanKey } from "#/domains/traces/waterfall/layout.ts"
import { parseTraceIdParam } from "#/shared/api/ids.ts"
import { pageHead, queryOrNotFound } from "#/shared/router/route.ts"
import { PageHeader } from "@/components/page-header.tsx"

export const Route = createFileRoute("/_app/_project/traces/$traceId")({
  params: { parse: ({ traceId }) => parseTraceIdParam(traceId) },
  staticData: { section: "performance" },
  validateSearch: parseTraceDetailSearch,
  loaderDeps: ({ search }) => ({ projectId: search.projectId }),
  loader: async ({ context, params }) => {
    const organizationId = context.project?.organizationId ?? context.organizationId
    if (organizationId === undefined) return
    await queryOrNotFound(
      context.queryClient.query(traceQueries.organizationDetail(organizationId, params.traceId)),
    )
  },
  remountDeps: ({ params }) => params.traceId,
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
          selectedSpanKey={
            search.spanId === undefined
              ? undefined
              : spanKey(search.spanProjectId ?? project.projectId, search.spanId)
          }
          onSelectSpan={(span) => {
            void navigate({
              search: traceSpanSearch(project.projectId, span),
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
  selectedSpanKey,
  onSelectSpan,
}: {
  readonly organizationId: OrganizationId
  readonly projectId: ProjectId
  readonly projectSlug: string
  readonly projectSlugs: ReadonlyMap<ProjectId, string>
  readonly traceId: TraceId
  readonly selectedSpanKey: string | undefined
  readonly onSelectSpan: (span: TraceSpan | undefined) => void
}) {
  const { data } = useSuspenseQuery(traceQueries.organizationDetail(organizationId, traceId))
  return (
    <TraceView
      trace={data}
      traceId={traceId}
      projectId={projectId}
      projectSlug={projectSlug}
      projectSlugs={projectSlugs}
      selectedSpanKey={selectedSpanKey}
      onSelectSpan={onSelectSpan}
    />
  )
}
