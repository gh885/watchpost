import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { traceQueries } from "#/domains/traces/queries.ts"
import { TraceView } from "#/domains/traces/TraceView.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle, queryOrNotFound } from "#/shared/lib/route.ts"

export const Route = createFileRoute("/_app/_project/traces/$traceId")({
  staticData: { section: "issues" },
  loader: async ({ context, params }) => {
    const { project } = context
    if (project === undefined) return
    await queryOrNotFound(
      context.queryClient.query(traceQueries.detail(project.projectId, params.traceId)),
    )
  },
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, match.context.i18n.t("traces:title")) }],
  }),
  component: TraceDetailRoute,
})

function TraceDetailRoute() {
  const { traceId } = Route.useParams()
  const search = Route.useSearch()
  const { t } = useTranslation("traces")
  const projects = useProjects(search.projectId)
  if (projects.project === undefined) return null

  return (
    <>
      <PageHeader crumbs={[t("title")]} title={traceId} />
      <div
        data-scroll-restoration-id="console-scroll"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4"
      >
        <TraceDetailContent projectId={projects.project.projectId} traceId={traceId} />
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
