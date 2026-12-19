import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"

import { IssueDetailShell } from "#/domains/issues/detail/Shell.tsx"
import { parseIssueDetailSearch } from "#/domains/issues/search.ts"
import { useProjects, useSyncDefaultProject } from "#/domains/projects/queries.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"

export const Route = createFileRoute("/issues/$issueId")({
  validateSearch: parseIssueDetailSearch,
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "issues:title") }] }),
  component: IssueDetailRoute,
})

function IssueDetailRoute() {
  const { issueId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const projects = useProjects(search.projectId)
  useSyncDefaultProject(search.projectId, projects.project)

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-pt-34">
      {projects.isPending || projects.isError || !projects.project ? (
        <div className="p-4">
          <QueryState
            pending={projects.isPending}
            error={projects.error}
            onRetry={() => void projects.refetch()}
          />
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
