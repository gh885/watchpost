import { IconChevron } from "@sentry/icons/chevron"
import { IconPause } from "@sentry/icons/pause"
import { IconPlay } from "@sentry/icons/play"
import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { parseIssueSearch } from "@watchpost/issues"
import { getUnixTime, subHours } from "date-fns"
import { Option } from "effect"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"

import { useSessionUserId } from "#/auth/client.ts"
import { IssueAssistantActions } from "#/domains/issues/IssueAssistantActions.tsx"
import { IssueRetentionNotice } from "#/domains/issues/IssueRetentionNotice.tsx"
import { IssuesTable } from "#/domains/issues/IssuesTable.tsx"
import { IssuesToolbar } from "#/domains/issues/IssuesToolbar.tsx"
import {
  issueQueries,
  useBatchIssueStatus,
  useIssueAssignee,
  useIssuePriority,
  useMergeIssues,
  type IssueListFilters,
} from "#/domains/issues/queries.ts"
import { SavedIssueViews } from "#/domains/issues/SavedIssueViews.tsx"
import { issueSearchErrorMessage } from "#/domains/issues/search-errors.ts"
import {
  parseIssuesSearch,
  type IssuesSearch,
  type IssuesSearchPatch,
} from "#/domains/issues/search.ts"
import { useOrganizationMembers } from "#/domains/organizations/queries.ts"
import { useProjects, useSyncDefaultProject } from "#/domains/projects/queries.ts"
import { issueViewLabels } from "#/layout/nav.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { resolveRangeWindow } from "#/shared/lib/time.ts"
import { QueryError } from "#/shared/query/feedback.tsx"
import { mutationToast } from "#/shared/query/mutations.ts"
import {
  Badge,
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Pagination,
  PaginationContent,
  PaginationItem,
  Skeleton,
} from "@/index.ts"

const PAGE_SIZE = 50

function issueListFilters(
  search: IssuesSearch,
  query: string,
): { readonly range: string; readonly filters: IssueListFilters } {
  const level =
    search.view === "errors" ? "error" : search.view === "warnings" ? "warning" : undefined
  const environments = search.environment?.split(",").filter(Boolean) ?? []
  const range = search.range ?? "7d"
  const filters: IssueListFilters = {
    ...(search.status === undefined || search.status === "all" ? {} : { status: search.status }),
    search: query,
    ...(level === undefined ? {} : { level }),
    ...(environments.length > 0 ? { environments } : {}),
    ...(search.release === undefined ? {} : { release: search.release }),
    ...(search.sort === undefined ? {} : { sort: search.sort }),
    ...(search.trend === undefined ? {} : { trend: search.trend }),
    range,
    ...(search.range === "custom" && search.start !== undefined && search.end !== undefined
      ? { start: search.start, end: search.end }
      : {}),
  }
  return { range, filters }
}

export const Route = createFileRoute("/issues/")({
  validateSearch: parseIssuesSearch,
  head: ({ match }) => ({ meta: [{ title: pageTitle(match.context.i18n, "issues:title") }] }),
  component: IssuesRoute,
})

function IssuesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t } = useTranslation("issues")
  const { t: tc } = useTranslation("common")
  const { t: tn } = useTranslation("nav")
  const userId = useSessionUserId()
  const projects = useProjects(search.projectId)
  useSyncDefaultProject(search.projectId, projects.project)
  const [realtime, setRealtime] = useState(false)
  const deferredQuery = useDeferredValue(search.query ?? "is:unresolved")
  const searchValidation = parseIssueSearch(Option.some(deferredQuery))
  const queryDiagnostic = searchValidation.diagnostics[0]
  const projectId = projects.project?.projectId ?? ""
  const { range, filters } = issueListFilters(search, deferredQuery)
  const query = useInfiniteQuery({
    ...issueQueries.list(projects.project?.projectId, filters, queryDiagnostic === undefined),
    refetchInterval: realtime ? 10_000 : false,
  })
  const refTime = new Date(query.dataUpdatedAt)
  const windowStart =
    resolveRangeWindow(range, search.start, search.end, refTime).start ??
    getUnixTime(subHours(refTime, 7 * 24))
  const view = search.view ?? "feed"
  const key = JSON.stringify([userId, projectId, search])
  const [pagination, setPagination] = useState({ key, index: 0 })
  const [selection, setSelection] = useState<{ key: string; ids: readonly string[] }>({
    key,
    ids: [],
  })
  const selected = selection.key === key ? selection.ids : []
  const batch = useBatchIssueStatus(projectId)
  const merge = useMergeIssues(projectId)
  const priorityMutation = useIssuePriority(projectId)
  const assigneeMutation = useIssueAssignee(projectId)
  const members = useOrganizationMembers(projects.project?.organizationId)
  const issues = query.data ?? []
  const pageIndex = Math.min(
    pagination.key === key ? pagination.index : 0,
    Math.max(0, Math.ceil(issues.length / PAGE_SIZE) - 1),
  )
  const rows = issues.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
  const period = search.range === "custom" ? t("range.custom") : (search.range ?? "7d")
  const hasLoadedNextPage = (pageIndex + 1) * PAGE_SIZE < issues.length
  const retry = () => void query.refetch()
  const clearSelection = () => {
    setSelection({ key, ids: [] })
  }
  const patchSearch = (patch: IssuesSearchPatch, replace = false) =>
    void navigate({ search: (prev) => parseIssuesSearch({ ...prev, ...patch }), replace })

  async function nextPage() {
    const index = pageIndex + 1
    if (hasLoadedNextPage) {
      setPagination({ key, index })
      return
    }
    const result = await query.fetchNextPage()
    if ((result.data?.length ?? 0) > index * PAGE_SIZE) setPagination({ key, index })
  }

  return (
    <>
      <PageHeader
        title={issueViewLabels(tn)[view]}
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
      <div className="console-issues-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-3">
        <div className="console-issues-toolbar-container">
          <IssuesToolbar
            search={search}
            projects={projects.projects}
            projectId={projects.project?.projectId}
            userId={userId}
            members={members.data ?? []}
            onChange={patchSearch}
          />
        </div>
        <div className="console-issues-content">
          {projects.project === undefined ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{tc("projects.empty")}</EmptyTitle>
                <EmptyDescription>{tc("projects.emptyDescription")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : view === "views" ? (
            <SavedIssueViews projectId={projects.project.projectId} />
          ) : !["feed", "errors", "warnings"].includes(view) ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{tn("preview.unavailable")}</EmptyTitle>
                <EmptyDescription>{tn("preview.description")}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : queryDiagnostic !== undefined ? (
            <QueryError
              title={t("search.errorTitle")}
              description={issueSearchErrorMessage(
                queryDiagnostic,
                queryDiagnostic.key,
                queryDiagnostic.value,
                t,
              )}
            />
          ) : query.isPending ? (
            <div className="flex flex-col gap-3 p-8">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : query.isLoadingError ? (
            <QueryError onRetry={retry} />
          ) : (
            <>
              {query.isRefetchError && (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-4 border-b bg-card px-4 py-2 text-sm text-destructive"
                >
                  <span>{tc("query.errorDescription")}</span>
                  <Button variant="outline" size="sm" onClick={retry}>
                    {tc("query.retry")}
                  </Button>
                </div>
              )}
              {search.release !== undefined && (
                <div className="mb-2 flex items-center gap-2">
                  <Badge variant="secondary">
                    {t("filters.release", { version: search.release })}
                    <button
                      type="button"
                      aria-label={t("filters.clearRelease")}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        patchSearch({ release: undefined }, true)
                      }}
                    >
                      ×
                    </button>
                  </Badge>
                </div>
              )}
              <IssueRetentionNotice start={windowStart} />
              <div data-slot="issue-table">
                <IssuesTable
                  rows={rows}
                  selected={selected}
                  onSelectedChange={(ids) => {
                    setSelection({ key, ids })
                  }}
                  userId={userId}
                  period={period}
                  periodLabel={
                    search.range === "custom"
                      ? t("feed.selectedPeriod")
                      : t("feed.lastPeriod", { period })
                  }
                  periodStart={windowStart}
                  trendRange={search.trend ?? "auto"}
                  onTrendRangeChange={(trend) => {
                    patchSearch({ trend })
                  }}
                  batchBusy={batch.isPending || merge.isPending}
                  onBatchMerge={() => {
                    merge.mutate(
                      selected,
                      mutationToast({
                        success: (result) => t("feed.merged", { count: result.children.length }),
                        error: t("feed.mergeError"),
                        onSuccess: clearSelection,
                      }),
                    )
                  }}
                  onBatchPriority={(priority) => {
                    priorityMutation.mutate(
                      { issueIds: selected, priority },
                      { onSuccess: clearSelection },
                    )
                  }}
                  onBatchStatus={(nextStatus) => {
                    batch.mutate(
                      { ids: selected, status: nextStatus },
                      mutationToast({
                        error: t("detail.updateError"),
                        onSuccess: clearSelection,
                      }),
                    )
                  }}
                  members={members.data ?? []}
                  currentUserId={userId}
                  fieldsBusy={priorityMutation.isPending || assigneeMutation.isPending}
                  onPriorityChange={(issueId, priority) => {
                    priorityMutation.mutate(
                      { issueIds: [issueId], priority },
                      mutationToast({ error: t("feed.priorityError") }),
                    )
                  }}
                  onAssigneeChange={(issueId, assigneeId) => {
                    assigneeMutation.mutate(
                      { issueId, assigneeId },
                      mutationToast({ error: t("feed.assigneeError") }),
                    )
                  }}
                  platform={Option.getOrUndefined(projects.project.platform)}
                  projectId={projects.project.projectId}
                  projectSlug={projects.project.slug}
                />
                {rows.length === 0 && (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>{t("feed.noResults")}</EmptyTitle>
                      <EmptyDescription>{t("feed.noResultsDescription")}</EmptyDescription>
                    </EmptyHeader>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void navigate({
                          search: projects.project ? { projectId: projects.project.projectId } : {},
                        })
                      }
                    >
                      {t("feed.reset")}
                    </Button>
                  </Empty>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-muted-foreground">
                <span />
                <div className="flex items-center gap-4">
                  <span>
                    {query.hasNextPage
                      ? t("feed.paginationLoaded", {
                          start: rows.length ? pageIndex * PAGE_SIZE + 1 : 0,
                          end: pageIndex * PAGE_SIZE + rows.length,
                          count: issues.length,
                        })
                      : t("feed.pagination", {
                          start: rows.length ? pageIndex * PAGE_SIZE + 1 : 0,
                          end: pageIndex * PAGE_SIZE + rows.length,
                          total: issues.length,
                        })}
                  </span>
                  <Pagination className="mx-0 w-auto justify-end">
                    <PaginationContent>
                      <PaginationItem>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={t("feed.previous")}
                          disabled={pageIndex === 0 || query.isFetchingNextPage}
                          onClick={() => {
                            setPagination({ key, index: pageIndex - 1 })
                          }}
                        >
                          <IconChevron aria-hidden="true" direction="left" />
                        </Button>
                      </PaginationItem>
                      <PaginationItem>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={t("feed.next")}
                          disabled={
                            (!hasLoadedNextPage && !query.hasNextPage) || query.isFetchingNextPage
                          }
                          onClick={() => void nextPage()}
                        >
                          <IconChevron aria-hidden="true" direction="right" />
                        </Button>
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
