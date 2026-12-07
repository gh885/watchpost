import { IconChevron } from "@sentry/icons/chevron"
import { IconMegaphone } from "@sentry/icons/megaphone"
import { IconPause } from "@sentry/icons/pause"
import { IconPlay } from "@sentry/icons/play"
import { IconSeer } from "@sentry/icons/seer"
import { useInfiniteQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { getUnixTime, subHours } from "date-fns"
import { useDeferredValue, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import {
  Button,
  ButtonGroup,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@watchpost/ui"
import { IssuesTable } from "#/domains/issues/IssuesTable.tsx"
import { IssuesToolbar } from "#/domains/issues/IssuesToolbar.tsx"
import { issuesQueryOptions } from "#/domains/issues/queries.ts"
import { parseIssuesSearch } from "#/domains/issues/search.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { issueViewLabels } from "#/layout/nav.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"

const ISSUE_STATUSES = ["unresolved", "resolved", "ignored"] as const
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
  const [now] = useState(() => new Date())
  const deferredQuery = useDeferredValue(search.query ?? "is:unresolved")
  const queryStatus = /(?:^|\s)is:(unresolved|resolved|ignored)(?:\s|$)/.exec(deferredQuery)?.[1]
  const status = ISSUE_STATUSES.find((value) => value === queryStatus) ?? search.status
  const level =
    search.view === "errors" ? "error" : search.view === "warnings" ? "warning" : undefined
  const query = useInfiniteQuery({
    ...issuesQueryOptions(projects.userId, projects.project?.projectId ?? "", {
      ...(status === undefined || status === "all" ? {} : { status }),
      search: deferredQuery
        .replace(/(?:^|\s)is:(?:unresolved|resolved|ignored)(?=\s|$)/g, " ")
        .trim(),
      ...(level === undefined ? {} : { level }),
      start: getUnixTime(subHours(now, search.range === "24h" ? 24 : 14 * 24)),
    }),
    refetchInterval: realtime ? 10_000 : false,
  })
  const view = search.view ?? "feed"
  const unavailable = !["feed", "errors", "warnings"].includes(view)
  const key = JSON.stringify([projects.userId, projects.project?.projectId, search])
  const [pagination, setPagination] = useState({ key, index: 0 })
  const [selection, setSelection] = useState<{ key: string; ids: ReadonlyArray<string> }>({
    key,
    ids: [],
  })
  const selected = selection.key === key ? selection.ids : []
  const issues = (query.data ?? []).toSorted((a, b) =>
    search.sort === "events" ? b.count - a.count : b.last_seen - a.last_seen,
  )
  const pageIndex = Math.min(
    pagination.key === key ? pagination.index : 0,
    Math.max(0, Math.ceil(issues.length / PAGE_SIZE) - 1),
  )
  const rows = issues.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE)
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
              onClick={() => setRealtime(!realtime)}
            >
              {realtime ? (
                <IconPause aria-hidden="true" className="size-3.5" />
              ) : (
                <IconPlay aria-hidden="true" className="size-3.5" />
              )}
            </Button>
            <Button
              variant="outline"
              size="default"
              aria-label={t("feed.askSeer")}
              onClick={() => toast(t("feed.seerUnavailable"))}
            >
              <IconSeer aria-hidden="true" className="size-3.5" />
              <span>{t("feed.askSeer")}</span>
            </Button>
            <Button
              variant="ghost"
              size="default"
              aria-label={t("feed.feedback")}
              onClick={() => toast(tn("preview.description"))}
            >
              <IconMegaphone aria-hidden="true" className="size-3.5" />
              <span>{t("feed.feedback")}</span>
            </Button>
          </>
        }
      />
      <div className="console-issues-body pt-3 px-4 pb-3 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="console-issues-toolbar-container">
          <IssuesToolbar
            search={search}
            projects={projects.projects}
            projectId={projects.project?.projectId}
            onChange={(next, replace = false) => {
              void navigate({ search: (previous) => ({ ...previous, ...next }), replace })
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
              <div className="console-feed-table overflow-hidden border rounded-md">
                <IssuesTable
                  rows={rows}
                  selected={selected}
                  onSelectedChange={(ids) => setSelection({ key, ids })}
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
                        void navigate({ search: { projectId: projects.project?.projectId } })
                      }}
                    >
                      {t("feed.reset")}
                    </Button>
                  </Empty>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 mt-4 text-muted-foreground">
                <span className="text-xs">{t("feed.placeholderColumns")}</span>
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
                  <ButtonGroup>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={t("feed.previous")}
                      disabled={pageIndex === 0 || query.isFetchingNextPage}
                      onClick={() => setPagination({ key, index: pageIndex - 1 })}
                    >
                      <IconChevron aria-hidden="true" direction="left" />
                    </Button>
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
                  </ButtonGroup>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}
