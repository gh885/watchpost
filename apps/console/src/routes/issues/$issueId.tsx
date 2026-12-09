import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"

import { IssueDetailShell } from "#/domains/issues/detail/Shell.tsx"
import { type IssueDetailSearchPatch, parseIssueDetailSearch } from "#/domains/issues/search.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"

export const Route = createFileRoute("/issues/$issueId")({
  validateSearch: parseIssueDetailSearch,
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "issues:title") }],
  }),
  component: IssueDetailRoute,
})

function IssueDetailRoute() {
  const { issueId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const projects = useProjects(search.projectId)

  const updateSearch = (patch: IssueDetailSearchPatch) => {
    void navigate({
      search: (previous) => parseIssueDetailSearch({ ...previous, ...patch }),
      replace: true,
    })
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      {projects.isPending || projects.isError || !projects.project ? (
        <div className="p-4">
          <QueryState
            pending={projects.isPending}
            error={projects.error}
            onRetry={() => {
              void projects.refetch()
            }}
          />
        </div>
      ) : (
        <IssueDetailShell
          issueId={issueId}
          project={projects.project}
          organizationId={projects.project.organizationId}
          userId={Option.fromUndefinedOr(projects.userId)}
          canWrite={projects.project.canWrite}
          search={search}
          onSearchChange={updateSearch}
        />
      )}
    </div>
  )
}
