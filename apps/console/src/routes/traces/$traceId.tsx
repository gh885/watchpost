import { useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { useProjects } from "#/domains/projects/queries.ts"
import { parseProjectSearch } from "#/domains/projects/search.ts"
import { traceQueryOptions } from "#/domains/traces/queries.ts"
import { TraceView } from "#/domains/traces/TraceView.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryBoundary, QueryState } from "#/shared/query/QueryState.tsx"

export const Route = createFileRoute("/traces/$traceId")({
  validateSearch: parseProjectSearch,
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "traces:title") }] }),
  component: TraceDetailRoute,
})

function TraceDetailRoute() {
  const { traceId } = Route.useParams()
  const search = Route.useSearch()
  const { t } = useTranslation("traces")
  const projects = useProjects(search.projectId)
  const project = projects.project
  const query = useQuery(
    traceQueryOptions(Option.fromUndefinedOr(projects.userId), project?.projectId ?? "", traceId),
  )

  return (
    <>
      <PageHeader crumbs={[t("title")]} title={traceId} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4">
        {projects.isPending || projects.isError || project === undefined ? (
          <QueryState
            pending={projects.isPending}
            error={projects.error}
            onRetry={() => void projects.refetch()}
          />
        ) : (
          <QueryBoundary query={query}>
            {(trace) => <TraceView trace={trace} projectId={project.projectId} />}
          </QueryBoundary>
        )}
      </div>
    </>
  )
}
