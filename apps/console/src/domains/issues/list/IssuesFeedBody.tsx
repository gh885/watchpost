import type { UseInfiniteQueryResult } from "@tanstack/react-query"
import type { Issue, ProjectListItem } from "@watchpost/contract"
import type { IssueSearchDiagnostic } from "@watchpost/issues"
import { Option } from "effect"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { IssueRetentionNotice } from "#/domains/issues/controls/IssueRetentionNotice.tsx"
import {
  useBatchIssueStatus,
  useIssueAssignee,
  useIssuePriority,
  useMergeIssues,
} from "#/domains/issues/queries.ts"
import { issueSearchErrorMessage } from "#/domains/issues/search/errors.ts"
import type { IssuesSearch, IssuesSearchPatch } from "#/domains/issues/search/params.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { mutationToast } from "#/shared/query/mutations.ts"
import {
  QueryError,
  QueryPendingSkeleton,
  RefetchErrorBanner,
} from "#/shared/query/QueryFeedback.tsx"
import { Badge } from "@/index.ts"

import { IssuesTable } from "./IssuesTable.tsx"

const EMPTY_ISSUES: readonly Issue[] = []
const EMPTY_SELECTION: readonly string[] = []

export function IssuesFeedBody({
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
