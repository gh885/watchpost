import { IconChevron } from "@sentry/icons/chevron"
import { IconPause } from "@sentry/icons/pause"
import { IconPlay } from "@sentry/icons/play"
import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { getUnixTime, subHours } from "date-fns"
import { useDeferredValue, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Option } from "effect"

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
  toast,
} from "@/index.ts"
import { IssueAssistantActions } from "#/domains/issues/IssueAssistantActions.tsx"
import { IssueRetentionNotice } from "#/domains/issues/IssueRetentionNotice.tsx"
import { IssuesTable } from "#/domains/issues/IssuesTable.tsx"
import { IssuesToolbar } from "#/domains/issues/IssuesToolbar.tsx"
import { SavedIssueViews } from "#/domains/issues/SavedIssueViews.tsx"
import {
  issuesQueryOptions,
  useBatchIssueStatus,
  useIssueAssignee,
  useIssuePriority,
} from "#/domains/issues/queries.ts"
import { useOrganizationMembers } from "#/domains/organizations/queries.ts"
import { parseIssuesSearch } from "#/domains/issues/search.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { issueViewLabels } from "#/layout/nav.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import { resolveRangeWindow } from "#/shared/lib/time.ts"

const PAGE_SIZE = 50

export const Route = createFileRoute("/issues/")({
  validateSearch: parseIssuesSearch,
  head: ({ match }) => {
    const { t } = match.context.i18n
    return {
      meta: [{ title: t("app:pageTitle", { app: t("app:title"), page: t("issues:title") }) }],
    }
  },
  component: IssuesRoute,
})

function IssuesRoute() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { t } = useTranslation("issues")
  const { t: tn } = useTranslation("nav")
  const { t: tc } = useTranslation("common")
  const projects = useProjects(search.projectId)
  const [realtime, setRealtime] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const deferredQuery = useDeferredValue(search.query ?? "is:unresolved")
  const status = search.status
  const level =
    search.view === "errors" ? "error" : search.view === "warnings" ? "warning" : undefined
  const environments = search.environment?.split(",").filter(Boolean) ?? []
  const customWindow =
    search.range === "custom" && search.start !== undefined && search.end !== undefined
      ? { start: search.start, end: search.end }
      : undefined
  const windowStart =
    resolveRangeWindow(search.range ?? "7d", search.start, search.end, now).start ??
    getUnixTime(subHours(now, 7 * 24))
  const query = useInfiniteQuery({
    ...issuesQueryOptions(
      Option.fromUndefinedOr(projects.userId),
      projects.project?.projectId ?? "",
      {
        ...(status === undefined || status === "all" ? {} : { status }),
        search: deferredQuery,
        ...(level === undefined ? {} : { level }),
        ...(environments.length > 0 ? { environments } : {}),
        ...(search.release === undefined ? {} : { release: search.release }),
        ...(search.sort === undefined ? {} : { sort: search.sort }),
        ...(search.trend === undefined ? {} : { trend: search.trend }),
        start: windowStart,
        ...(customWindow === undefined ? {} : { end: customWindow.end }),
      },
    ),
    refetchInterval: realtime ? 10_000 : false,
  })
  useEffect(() => {
    if (!realtime) return undefined
    const timer = globalThis.setInterval(() => {
      setNow(new Date())
    }, 10_000)
    return () => {
      globalThis.clearInterval(timer)
    }
  }, [realtime])
  const view = search.view ?? "feed"
  const unavailable = !["feed", "errors", "warnings"].includes(view)
  const key = JSON.stringify([projects.userId, projects.project?.projectId, search])
  const [pagination, setPagination] = useState({ key, index: 0 })
  const [selection, setSelection] = useState<{ key: string; ids: readonly string[] }>({
    key,
    ids: [],
  })
  const selected = selection.key === key ? selection.ids : []
  const batch = useBatchIssueStatus(
    Option.fromUndefinedOr(projects.userId),
    projects.project?.projectId ?? "",
  )
  const priorityMutation = useIssuePriority(
    Option.fromUndefinedOr(projects.userId),
    projects.project?.projectId ?? "",
  )
  const assigneeMutation = useIssueAssignee(
    Option.fromUndefinedOr(projects.userId),
    projects.project?.projectId ?? "",
  )
  const members = useOrganizationMembers(Option.fromUndefinedOr(projects.project?.organizationId))
  const issues = query.data ?? []
  const pageIndex = Math.min(
    pagination.key === key ? pagination.index : 0,
    Math.max(0, Math.ceil(issues.length / PAGE_SIZE) - 1),
  )
  const rows = issues.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
  const period = search.range === "custom" ? t("range.custom") : (search.range ?? "7d")
  const periodLabel =
    search.range === "custom" ? t("feed.selectedPeriod") : t("feed.lastPeriod", { period })
  const hasLoadedNextPage = (pageIndex + 1) * PAGE_SIZE < issues.length
  const retry = () => {
    void query.refetch()
  }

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
                if (!realtime) setNow(new Date())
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
      <div className="console-issues-body pt-3 px-4 pb-3 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="console-issues-toolbar-container">
          <IssuesToolbar
            search={search}
            projects={projects.projects}
            projectId={projects.project?.projectId}
            userId={projects.userId}
            members={members.data ?? []}
            onChange={(next, replace = false) => {
              void navigate({
                search: (previous) => parseIssuesSearch({ ...previous, ...next }),
                replace,
              })
            }}
          />
        </div>
        <div className="console-issues-content">
          {projects.isPending || projects.isError || !projects.project ? (
            <QueryState
              pending={projects.isPending}
              error={projects.error}
              onRetry={() => {
                void projects.refetch()
              }}
            />
          ) : view === "views" ? (
            <SavedIssueViews userId={projects.userId} projectId={projects.project.projectId} />
          ) : unavailable ? (
            <QueryState
              emptyTitle={tn("preview.unavailable")}
              emptyDescription={tn("preview.description")}
            />
          ) : query.isPending ? (
            <QueryState pending />
          ) : query.isLoadingError ? (
            <QueryState error={query.error} onRetry={retry} />
          ) : (
            <>
              {query.isRefetchError ? (
                <div
                  role="alert"
                  className="mb-2 flex items-center justify-between gap-2 rounded-md border p-2 text-xs"
                >
                  <span className="text-destructive">{tc("query.error")}</span>
                  <Button variant="outline" size="xs" onClick={retry}>
                    {tc("query.retry")}
                  </Button>
                </div>
              ) : null}
              {search.release === undefined ? null : (
                <div className="mb-2 flex items-center gap-2">
                  <Badge variant="secondary">
                    {t("filters.release", { version: search.release })}
                    <button
                      type="button"
                      aria-label={t("filters.clearRelease")}
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        void navigate({
                          search: (previous) =>
                            parseIssuesSearch({ ...previous, release: undefined }),
                          replace: true,
                        })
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
                  userId={projects.userId}
                  period={period}
                  periodLabel={periodLabel}
                  periodStart={windowStart}
                  trendRange={search.trend ?? "auto"}
                  onTrendRangeChange={(trend) => {
                    void navigate({ search: (previous) => ({ ...previous, trend }) })
                  }}
                  batchBusy={batch.isPending}
                  onBatchPriority={(priority) => {
                    priorityMutation.mutate(
                      { issueIds: selected, priority },
                      {
                        onSuccess: () => {
                          setSelection({ key, ids: [] })
                        },
                      },
                    )
                  }}
                  onBatchStatus={(nextStatus) => {
                    batch.mutate(
                      { ids: selected, status: nextStatus },
                      {
                        onSuccess: () => {
                          setSelection({ key, ids: [] })
                        },
                        onError: () => {
                          toast.add({ title: t("detail.updateError"), type: "error" })
                        },
                      },
                    )
                  }}
                  members={members.data ?? []}
                  currentUserId={projects.userId}
                  fieldsBusy={priorityMutation.isPending || assigneeMutation.isPending}
                  onPriorityChange={(issueId, priority) => {
                    priorityMutation.mutate(
                      { issueIds: [issueId], priority },
                      {
                        onError: () => {
                          toast.add({ title: t("feed.priorityError"), type: "error" })
                        },
                      },
                    )
                  }}
                  onAssigneeChange={(issueId, assigneeId) => {
                    assigneeMutation.mutate(
                      { issueId, assigneeId },
                      {
                        onError: () => {
                          toast.add({ title: t("feed.assigneeError"), type: "error" })
                        },
                      },
                    )
                  }}
                  platform={Option.getOrUndefined(projects.project.platform)}
                  projectId={projects.project.projectId}
                  projectSlug={projects.project.slug}
                />
                {rows.length === 0 ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>{t("feed.noResults")}</EmptyTitle>
                      <EmptyDescription>{t("feed.noResultsDescription")}</EmptyDescription>
                    </EmptyHeader>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void navigate({
                          search:
                            projects.project === undefined
                              ? {}
                              : { projectId: projects.project.projectId },
                        })
                      }}
                    >
                      {t("feed.reset")}
                    </Button>
                  </Empty>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 mt-4 text-muted-foreground">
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
                          onClick={() => {
                            void nextPage()
                          }}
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
