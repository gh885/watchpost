import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { ensureProject } from "#/app/context.ts"
import { IssueDetailShell } from "#/domains/issues/detail/Shell.tsx"
import { issueQueries } from "#/domains/issues/queries.ts"
import { parseIssueDetailSearch } from "#/domains/issues/search.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { useSyncDefaultProject } from "#/domains/projects/search.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

export const Route = createFileRoute("/issues/$issueId")({
  validateSearch: parseIssueDetailSearch,
  loaderDeps: ({ search }) => ({
    projectId: search.projectId,
    environment: search.environment,
    range: search.range,
    start: search.start,
    end: search.end,
  }),
  loader: async ({ context, params, deps }) => {
    const project = await ensureProject(context.queryClient, deps.projectId)
    if (project === undefined) return
    const filters = {
      ...(deps.environment === undefined ? {} : { environment: deps.environment }),
      ...resolveRangeWindow(deps.range, deps.start, deps.end),
    }
    await context.queryClient.query(issueQueries.detail(project.projectId, params.issueId, filters))
  },
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "issues:title") }] }),
  component: IssueDetailRoute,
})

function IssueDetailRoute() {
  const { issueId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t: tc } = useTranslation("common")
  const projects = useProjects(search.projectId)
  useSyncDefaultProject(search.projectId, projects.project)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-34">
      {projects.project === undefined ? (
        <div className="p-4">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{tc("projects.empty")}</EmptyTitle>
              <EmptyDescription>{tc("projects.emptyDescription")}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <IssueDetailShell
          issueId={issueId}
          project={{
            projectId: projects.project.projectId,
            slug: projects.project.slug,
            platform: Option.getOrUndefined(projects.project.platform),
          }}
          organizationId={projects.project.organizationId}
          canWrite={projects.project.canWrite}
          search={search}
          onSearchChange={(patch) =>
            void navigate({
              search: (prev) => parseIssueDetailSearch({ ...prev, ...patch }),
              replace: true,
            })
          }
        />
      )}
    </div>
  )
}
