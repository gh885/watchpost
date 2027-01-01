import { useNavigate } from "@tanstack/react-router"
import { useTable } from "@tanstack/react-table"
import { useTanStackTableDevtools } from "@tanstack/react-table-devtools"
import type { Issue, IssueId, IssuePriority, IssueTrendRange, ProjectId } from "@watchpost/contract"
import type { MouseEvent } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/auth/organization.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import { DataTable } from "@/components/data-table/data-table.tsx"
import { Button } from "@/components/ui/button.tsx"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty.tsx"

import {
  isSelectionModifierClick,
  shouldIgnoreRowClick,
  useIssueReadState,
  useIssueToggle,
  useKeyedPagination,
} from "./issue-selection.ts"
import { createIssueColumns, issueTableFeatures } from "./IssueColumns.tsx"
import { advancePage, IssueBatchHeader, IssuesPagination } from "./IssuesPagination.tsx"

export type IssuesTableProps = {
  readonly issues: readonly Issue[]
  readonly resetKey: string
  readonly selected: readonly IssueId[]
  readonly onSelectedChange: (value: readonly IssueId[]) => void
  readonly trendRange: IssueTrendRange
  readonly onTrendRangeChange: (value: IssueTrendRange) => void
  readonly userId: string | undefined
  readonly onReset: () => void
  readonly project: {
    readonly id: ProjectId
    readonly slug: string
    readonly platform: string | undefined
  }
  readonly period: {
    readonly short: string
    readonly start: number
    readonly label: string
  }
  readonly batch: {
    readonly busy: boolean
    readonly canMerge: boolean
    readonly onStatus: (value: IssueStatusUpdate) => void
    readonly onPriority: (value: IssuePriority) => void
    readonly onMerge: () => void
  }
  readonly fields: {
    readonly busy: boolean
    readonly members: readonly OrganizationMember[]
    readonly currentUserId: string | undefined
    readonly onPriorityChange: (issueId: IssueId, priority: IssuePriority) => void
    readonly onAssigneeChange: (issueId: IssueId, assigneeId: string | null) => void
  }
  readonly paging: {
    readonly hasNextPage: boolean
    readonly isFetchingNextPage: boolean
    readonly onFetchNextPage: () => Promise<number>
  }
}

export function IssuesTable({
  issues,
  resetKey,
  selected,
  onSelectedChange,
  trendRange,
  onTrendRangeChange,
  userId,
  onReset,
  project,
  period,
  batch,
  fields,
  paging,
}: IssuesTableProps) {
  const { t } = useTranslation("issues")
  const navigate = useNavigate()
  const { pagination, onPaginationChange } = useKeyedPagination(resetKey, issues.length)
  const { read, markRead } = useIssueReadState(`watchpost.issues.read:${userId}:${project.id}`)
  const selectedSet = new Set(selected)
  const memberById = new Map(fields.members.map((member) => [member.id, member] as const))
  const toggle = useIssueToggle(resetKey, selected, onSelectedChange)
  const columns = createIssueColumns(t)

  const table = useTable({
    key: "issues-table",
    features: issueTableFeatures,
    columns,
    data: issues,
    getRowId: (issue) => issue.id,
    autoResetPageIndex: false,
    state: { pagination },
    onPaginationChange,
    meta: {
      projectId: project.id,
      projectSlug: project.slug,
      platform: project.platform,
      selectedSet,
      read,
      markRead,
      onSelectedChange,
      onToggle: toggle,
      period: period.short,
      periodStart: period.start,
      periodLabel: period.label,
      trendRange,
      onTrendRangeChange,
      members: fields.members,
      memberById,
      currentUserId: fields.currentUserId,
      fieldsBusy: fields.busy,
      onPriorityChange: fields.onPriorityChange,
      onAssigneeChange: fields.onAssigneeChange,
    },
  })
  useTanStackTableDevtools(table)

  const { pageIndex, pageSize } = table.state.pagination
  const visibleRows = table.getRowModel().rows
  const visibleIssues = visibleRows.map((row) => row.original)
  const hasLoadedNextPage = table.getCanNextPage()
  const isBusy = batch.busy || fields.busy

  const handleMarkSelectedRead = () => {
    markRead(selected)
    onSelectedChange([])
  }

  const handleRowClick = (
    row: (typeof visibleRows)[number],
    event: MouseEvent<HTMLTableRowElement>,
  ) => {
    const issue = row.original
    if (shouldIgnoreRowClick(event)) return
    if (isSelectionModifierClick(event)) {
      toggle(issue.id, !selectedSet.has(issue.id), event.shiftKey, visibleIssues)
      window.getSelection()?.removeAllRanges()
      return
    }
    if ((window.getSelection()?.toString() ?? "") !== "") return
    markRead(issue.id)
    void navigate({
      to: "/issues/$issueId",
      params: { issueId: issue.id },
      search: { projectId: project.id },
    })
  }

  return (
    <>
      <div data-slot="issue-table">
        <DataTable
          table={table}
          density="compact"
          fixedLayout
          truncateCells={false}
          headerRow={
            selected.length > 0 ? (
              <IssueBatchHeader
                colSpan={columns.length - 1}
                visibleIssues={visibleIssues}
                selected={selected}
                selectedSet={selectedSet}
                busy={isBusy}
                canMerge={batch.canMerge}
                projectId={project.id}
                projectSlug={project.slug}
                onSelectedChange={onSelectedChange}
                onStatus={batch.onStatus}
                onPriority={batch.onPriority}
                onMerge={batch.onMerge}
                onMarkRead={handleMarkSelectedRead}
              />
            ) : undefined
          }
          isRowSelected={(row) => selectedSet.has(row.original.id)}
          onRowClick={handleRowClick}
        />
        {visibleRows.length === 0 && (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{t("feed.noResults")}</EmptyTitle>
              <EmptyDescription>{t("feed.noResultsDescription")}</EmptyDescription>
            </EmptyHeader>
            <Button variant="outline" size="sm" onClick={onReset}>
              {t("feed.reset")}
            </Button>
          </Empty>
        )}
      </div>
      <IssuesPagination
        pageIndex={pageIndex}
        pageSize={pageSize}
        visibleCount={visibleRows.length}
        total={table.getRowCount()}
        hasNextPage={paging.hasNextPage}
        hasLoadedNextPage={hasLoadedNextPage}
        canPreviousPage={table.getCanPreviousPage()}
        isFetchingNextPage={paging.isFetchingNextPage}
        onPrevious={table.previousPage}
        onNext={() => {
          void advancePage(
            hasLoadedNextPage,
            pageIndex,
            pageSize,
            table.nextPage,
            table.setPageIndex,
            paging.onFetchNextPage,
          )
        }}
      />
    </>
  )
}
