import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { ensureProject } from "#/app/context.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { parseProjectSearch, useSyncDefaultProject } from "#/domains/projects/search.ts"
import { traceQueries } from "#/domains/traces/queries.ts"
import { TraceView } from "#/domains/traces/TraceView.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

export const Route = createFileRoute("/traces/$traceId")({
  validateSearch: parseProjectSearch,
  loaderDeps: ({ search }) => ({ projectId: search.projectId }),
  loader: async ({ context, params, deps }) => {
    const project = await ensureProject(context.queryClient, deps.projectId)
    if (project === undefined) return
    await context.queryClient.query(traceQueries.detail(project.projectId, params.traceId))
  },
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "traces:title") }] }),
  component: TraceDetailRoute,
})

function TraceDetailRoute() {
  const { traceId } = Route.useParams()
  const search = Route.useSearch()
  const { t } = useTranslation("traces")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(search.projectId)
  useSyncDefaultProject(search.projectId, projects.project)
  const { project } = projects

  return (
    <>
      <PageHeader crumbs={[t("title")]} title={traceId} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        {project === undefined ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{tc("projects.empty")}</EmptyTitle>
              <EmptyDescription>{tc("projects.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <TraceDetailContent projectId={project.projectId} traceId={traceId} />
        )}
      </div>
    </>
  )
}

function TraceDetailContent({
  projectId,
  traceId,
}: {
  readonly projectId: string
  readonly traceId: string
}) {
  const { data } = useSuspenseQuery(traceQueries.detail(projectId, traceId))
  return <TraceView trace={data} projectId={projectId} />
}
