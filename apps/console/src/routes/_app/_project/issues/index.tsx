import { IconPause } from "@sentry/icons/pause"
import { IconPlay } from "@sentry/icons/play"
import { useInfiniteQuery, useQuery, type UseInfiniteQueryResult } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams, useRouterState } from "@tanstack/react-router"
import type { Issue, ProjectListItem } from "@watchpost/contract"
import { parseIssueSearch, type IssueSearchDiagnostic } from "@watchpost/issues"
import { getUnixTime, subHours } from "date-fns"
import { Option } from "effect"
import { useDeferredValue, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { sessionQueries } from "#/auth/client.ts"
import { IssueAssistantActions } from "#/domains/issues/controls/IssueAssistantActions.tsx"
import { IssueRetentionNotice } from "#/domains/issues/controls/IssueRetentionNotice.tsx"
import { IssuesTable } from "#/domains/issues/list/IssuesTable.tsx"
import { IssuesToolbar } from "#/domains/issues/list/IssuesToolbar.tsx"
import { SavedIssueViews } from "#/domains/issues/list/SavedIssueViews.tsx"
import {
  issueQueries,
  useBatchIssueStatus,
  useIssueAssignee,
  useIssuePriority,
  useMergeIssues,
} from "#/domains/issues/queries.ts"
import { issueSearchErrorMessage } from "#/domains/issues/search/errors.ts"
import {
  issueListFilters,
  parseIssuesSearch,
  type IssuesSearch,
  type IssuesSearchPatch,
} from "#/domains/issues/search/params.ts"
import { organizationQueries, type OrganizationMember } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { issueViewLabel } from "#/layout/nav.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { resolveRangeWindow } from "#/shared/lib/format.ts"
import { QueryError, QueryPendingSkeleton, RefetchErrorBanner } from "#/shared/query/feedback.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import { prefetch } from "#/shared/query/queries.ts"
import { pageHead } from "#/shared/router/route.ts"
import { Badge, Button, Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/index.ts"

const EMPTY_ISSUES: readonly Issue[] = []
const EMPTY_SELECTION: readonly string[] = []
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
    if (parseIssueSearch(Option.some(rawQuery)).diagnostics.length > 0) return
    const { filters } = issueListFilters(deps, rawQuery)
    prefetch(context.queryClient.infiniteQuery(issueQueries.list(project.projectId, filters)))
  },
  head: pageHead("issues:title"),
  component: IssuesRoute,
})

function IssuesFeedBody({
  project,
  search,
  userId,
  members,
  realtime,
  queryDiagnostic,
  query,
  windowStart,
  selectionKey,
  onPatchSearch,
  onReset,
}: {
  readonly project: ProjectListItem
  readonly search: IssuesSearch
  readonly userId: string | undefined
  readonly members: readonly OrganizationMember[]
  readonly realtime: boolean
  readonly queryDiagnostic: IssueSearchDiagnostic | undefined
  readonly query: UseInfiniteQueryResult<readonly Issue[]>
  readonly windowStart: number
  readonly selectionKey: string
  readonly onPatchSearch: (patch: IssuesSearchPatch, replace?: boolean) => void
  readonly onReset: () => void
}) {
  const { t } = useTranslation("issues")
  const [selection, setSelection] = useState<{ key: string; ids: readonly string[] }>({
    key: selectionKey,
    ids: [],
  })
  const selected = selection.key === selectionKey ? selection.ids : EMPTY_SELECTION
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const batch = useBatchIssueStatus(project.projectId)
  const merge = useMergeIssues(project.projectId)
  const priorityMutation = useIssuePriority(project.projectId)
  const assigneeMutation = useIssueAssignee(project.projectId)
  const issues = query.data ?? EMPTY_ISSUES
  const period = search.range === "custom" ? t("range.custom") : (search.range ?? "7d")
  const clearSelection = () => {
    setSelection({ key: selectionKey, ids: [] })
  }

  if (queryDiagnostic !== undefined) {
    return (
      <QueryError
        title={t("search.errorTitle")}
        description={issueSearchErrorMessage(
          queryDiagnostic,
          queryDiagnostic.key,
          queryDiagnostic.value,
          t,
        )}
      />
    )
  }
  if (query.isPending) return <QueryPendingSkeleton />
  if (query.isLoadingError) {
    return (
      <QueryError
        onRetry={() => {
          void query.refetch()
        }}
      />
    )
  }

  return (
    <>
      {query.isRefetchError && <RefetchErrorBanner onRetry={() => query.refetch()} />}
      {search.release !== undefined && (
        <div className="mb-2 flex items-center gap-2">
          <Badge variant="secondary">
            {t("filters.release", { version: search.release })}
            <button
              type="button"
              aria-label={t("filters.clearRelease")}
              className="text-muted-foreground hover:text-foreground"
              onClick={() => {
                onPatchSearch({ release: undefined }, true)
              }}
            >
              ×
            </button>
          </Badge>
        </div>
      )}
      <IssueRetentionNotice start={windowStart} />
      <IssuesTable
        issues={issues}
        resetKey={`${selectionKey}:${realtime ? "live" : "paused"}`}
        onReset={onReset}
        selected={selected}
        onSelectedChange={(ids) => {
          setSelection({ key: selectionKey, ids })
        }}
        userId={userId}
        trendRange={search.trend ?? "auto"}
        onTrendRangeChange={(trend) => {
          onPatchSearch({ trend })
        }}
        project={{
          id: project.projectId,
          slug: project.slug,
          platform: Option.getOrUndefined(project.platform),
        }}
        period={{
          short: period,
          start: windowStart,
          label:
            search.range === "custom" ? t("feed.selectedPeriod") : t("feed.lastPeriod", { period }),
        }}
        paging={{
          hasNextPage: query.hasNextPage,
          isFetchingNextPage: query.isFetchingNextPage,
          onFetchNextPage: async () => (await query.fetchNextPage()).data?.length ?? 0,
        }}
        batch={{
          busy: batch.isPending || merge.isPending || priorityMutation.isPending,
          canMerge: !issues.some(
            (issue) => selectedSet.has(issue.id) && issue.issue_category === "performance",
          ),
          onMerge: () => {
            merge.mutate(
              selected,
              mutationToast({
                success: (result) => t("feed.merged", { count: result.children.length }),
                error: t("feed.mergeError"),
                onSuccess: clearSelection,
              }),
            )
          },
          onPriority: (priority) => {
            priorityMutation.mutate(
              { issueIds: selected, priority },
              mutationToast({
                error: t("feed.priorityError"),
                onSuccess: clearSelection,
              }),
            )
          },
          onStatus: (nextStatus) => {
            batch.mutate(
              { ids: selected, status: nextStatus },
              mutationToast({
                error: t("detail.updateError"),
                onSuccess: clearSelection,
              }),
            )
          },
        }}
        fields={{
          members,
          currentUserId: userId,
          busy: priorityMutation.isPending || assigneeMutation.isPending,
          onPriorityChange: (issueId, priority) => {
            priorityMutation.mutate(
              { issueIds: [issueId], priority },
              mutationToast({ error: t("feed.priorityError") }),
            )
          },
          onAssigneeChange: (issueId, assigneeId) => {
            assigneeMutation.mutate(
              { issueId, assigneeId },
              mutationToast({ error: t("feed.assigneeError") }),
            )
          },
        }}
      />
    </>
  )
}

function IssuesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t } = useTranslation("issues")
  const { t: tn } = useTranslation("nav")
  const userId = useQuery(sessionQueries.current()).data?.user.id
  const projects = useProjects(search.projectId)
  const [realtime, setRealtime] = useState(false)
  const deferredQuery = useDeferredValue(search.query ?? "is:unresolved")
  const queryDiagnostic = parseIssueSearch(Option.some(deferredQuery)).diagnostics[0]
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
