import { IconPause } from "@sentry/icons/pause"
import { IconPlay } from "@sentry/icons/play"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams, useRouterState } from "@tanstack/react-router"
import { parseIssueSearch } from "@watchpost/contract"
import { getUnixTime, subHours } from "date-fns"
import { Option, Result } from "effect"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"

import { sessionQueries } from "#/auth/client.ts"
import { organizationQueries } from "#/auth/organization.ts"
import { ProjectFeedbackView } from "#/domains/events/ProjectFeedbackView.tsx"
import { IssueAssistantActions } from "#/domains/issues/controls/IssueAssistantActions.tsx"
import { IssuesFeedBody } from "#/domains/issues/list/IssuesFeedBody.tsx"
import { IssuesToolbar } from "#/domains/issues/list/IssuesToolbar.tsx"
import { SavedIssueViews } from "#/domains/issues/list/SavedIssueViews.tsx"
import { issueQueries } from "#/domains/issues/queries.ts"
import {
  issueListFilters,
  parseIssuesSearch,
  type IssuesSearchPatch,
} from "#/domains/issues/search/params.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { issueViewLabel } from "#/layout/nav.ts"
import { resolveRangeWindow } from "#/shared/format.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "#/shared/ui/PageHeader.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

const LIVE_VIEWS = new Set(["feed", "errors", "warnings"])

export const Route = createFileRoute("/_app/_project/issues/")({
  validateSearch: parseIssuesSearch,
  search: { middlewares: [stripSearchParams({ view: "feed", trend: "auto", status: "all" })] },
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => {
    const { project } = context
    if (project === undefined) return
    if (context.organizationId !== undefined) {
      prefetch(context.queryClient.query(organizationQueries.members(context.organizationId)))
    }
    const view = deps.view ?? "feed"
    if (view === "views") {
      prefetch(context.queryClient.query(issueQueries.views(project.projectId)))
      return
    }
    if (!LIVE_VIEWS.has(view)) return
    const rawQuery = deps.query ?? "is:unresolved"
    if (Result.isFailure(parseIssueSearch(Option.some(rawQuery)))) return
    const { filters } = issueListFilters(deps, rawQuery)
    prefetch(context.queryClient.infiniteQuery(issueQueries.list(project.projectId, filters)))
  },
  head: pageHead("issues:title"),
  component: IssuesRoute,
})

function IssuesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t } = useTranslation("issues")
  const { t: tn } = useTranslation("nav")
  const userId = useQuery(sessionQueries.current()).data?.user.id
  const projects = useProjects(search.projectId)
  const [realtime, setRealtime] = useState(false)
  const deferredQuery = useDeferredValue(search.query ?? "is:unresolved")
  const queryParse = parseIssueSearch(Option.some(deferredQuery))
  const queryDiagnostic = Result.isFailure(queryParse) ? queryParse.failure[0] : undefined
  const view = search.view ?? "feed"
  const { range, filters } = issueListFilters(search, deferredQuery)
  const query = useInfiniteQuery({
    ...issueQueries.list(
      projects.project?.projectId,
      filters,
      LIVE_VIEWS.has(view) && queryDiagnostic === undefined,
    ),
    refetchInterval: realtime ? 10_000 : false,
  })
  const refTime = new Date(query.dataUpdatedAt)
  const windowStart =
    resolveRangeWindow(range, search.start, search.end, refTime).start ??
    getUnixTime(subHours(refTime, 7 * 24))
  const searchStr = useRouterState({ select: (state) => state.location.searchStr })
  const members = useQuery(organizationQueries.members(projects.project?.organizationId))
  const patchSearch = (patch: IssuesSearchPatch, replace = false) =>
    void navigate({
      search: (prev) => parseIssuesSearch({ ...prev, ...patch }),
      replace,
      resetScroll: false,
    })

  if (projects.project === undefined) return null
  const { project } = projects
  const selectionKey = `${userId ?? ""}:${project.projectId}:${searchStr}`

  return (
    <>
      <PageHeader
        title={issueViewLabel(tn, view)}
        actions={
          <>
            <Button
              variant="outline"
              size="icon"
              aria-label={realtime ? t("feed.pause") : t("feed.realtime")}
              aria-pressed={realtime}
              onClick={() => {
                if (!realtime) void query.refetch()
                setRealtime(!realtime)
              }}
            >
              {realtime ? (
                <IconPause aria-hidden="true" className="size-3.5" />
              ) : (
                <IconPlay aria-hidden="true" className="size-3.5" />
              )}
            </Button>
            <IssueAssistantActions />
          </>
        }
      />
      <div
        data-scroll-restoration-id="console-scroll"
        className="console-issues-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-3"
      >
        <div className="console-issues-toolbar-container">
          <IssuesToolbar
            search={search}
            projects={projects.projects}
            projectId={project.projectId}
            userId={userId}
            members={members.data ?? []}
            onChange={patchSearch}
          />
        </div>
        <div className="console-issues-content">
          {view === "views" ? (
            <SavedIssueViews projectId={project.projectId} />
          ) : view === "feedback" ? (
            <ProjectFeedbackView
              projectId={project.projectId}
              environment={filters.environments?.[0]}
              start={filters.start}
              end={filters.end}
              canWrite={project.canWrite}
            />
          ) : !LIVE_VIEWS.has(view) ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{tn("preview.unavailable")}</EmptyTitle>
                <EmptyDescription>{tn("preview.description")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <IssuesFeedBody
              project={project}
              search={search}
              userId={userId}
              members={members.data ?? []}
              realtime={realtime}
              queryDiagnostic={queryDiagnostic}
              query={query}
              windowStart={windowStart}
              selectionKey={selectionKey}
              onPatchSearch={patchSearch}
              onReset={() => void navigate({ search: { projectId: project.projectId } })}
            />
          )}
        </div>
      </div>
    </>
  )
}
