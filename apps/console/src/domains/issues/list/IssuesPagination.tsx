import { IconChevron } from "@sentry/icons/chevron"
import type { Issue, IssueId, IssuePriority, ProjectId } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import { Button } from "@/components/ui/button.tsx"
import { Pagination, PaginationContent, PaginationItem } from "@/components/ui/pagination.tsx"
import { TableHead, TableRow } from "@/components/ui/table.tsx"

import { IssueBatchActions } from "./IssueBatchActions.tsx"
import { renderSelectAll } from "./IssueColumns.tsx"

export function IssuesPagination({
  pageIndex,
  pageSize,
  visibleCount,
  total,
  hasNextPage,
  hasLoadedNextPage,
  canPreviousPage,
  isFetchingNextPage,
  onPrevious,
  onNext,
}: {
  readonly pageIndex: number
  readonly pageSize: number
  readonly visibleCount: number
  readonly total: number
  readonly hasNextPage: boolean
  readonly hasLoadedNextPage: boolean
  readonly canPreviousPage: boolean
  readonly isFetchingNextPage: boolean
  readonly onPrevious: () => void
  readonly onNext: () => void
}) {
  const { t } = useTranslation("issues")
  const start = visibleCount > 0 ? pageIndex * pageSize + 1 : 0
  const end = pageIndex * pageSize + visibleCount
  const summary = hasNextPage
    ? t("feed.paginationLoaded", { start, end, count: total })
    : t("feed.pagination", { start, end, total })

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-muted-foreground">
      <span />
      <div className="flex items-center gap-4">
        <span>{summary}</span>
        <Pagination className="mx-0 w-auto justify-end">
          <PaginationContent>
            <PaginationItem>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("feed.previous")}
                disabled={!canPreviousPage || isFetchingNextPage}
                onClick={onPrevious}
              >
                <IconChevron aria-hidden="true" direction="left" />
              </Button>
            </PaginationItem>
            <PaginationItem>
              <Button
                variant="outline"
                size="icon"
                aria-label={t("feed.next")}
                disabled={(!hasLoadedNextPage && !hasNextPage) || isFetchingNextPage}
                onClick={onNext}
              >
                <IconChevron aria-hidden="true" direction="right" />
              </Button>
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    </div>
  )
}

export function IssueBatchHeader({
  colSpan,
  visibleIssues,
  selected,
  selectedSet,
  busy,
  canMerge,
  projectId,
  projectSlug,
  onSelectedChange,
  onStatus,
  onPriority,
  onMerge,
  onMarkRead,
}: {
  readonly colSpan: number
  readonly visibleIssues: readonly Issue[]
  readonly selected: readonly IssueId[]
  readonly selectedSet: ReadonlySet<IssueId>
  readonly busy: boolean
  readonly canMerge: boolean
  readonly projectId: ProjectId
  readonly projectSlug: string
  readonly onSelectedChange: (value: readonly IssueId[]) => void
  readonly onStatus: (value: IssueStatusUpdate) => void
  readonly onPriority: (value: IssuePriority) => void
  readonly onMerge: () => void
  readonly onMarkRead: () => void
}) {
  const { t } = useTranslation("issues")
  return (
    <TableRow data-issue-batch-header>
      <TableHead data-column="select">
        {renderSelectAll(visibleIssues, selectedSet, onSelectedChange, t("feed.selectAll"))}
      </TableHead>
      <TableHead colSpan={colSpan}>
        <IssueBatchActions
          busy={busy}
          canMerge={canMerge}
          selected={selected}
          projectId={projectId}
          projectSlug={projectSlug}
          onStatus={onStatus}
          onPriority={onPriority}
          onMerge={onMerge}
          onClear={() => {
            onSelectedChange([])
          }}
          onMarkRead={onMarkRead}
        />
      </TableHead>
    </TableRow>
  )
}

export async function advancePage(
  hasLoadedNextPage: boolean,
  pageIndex: number,
  pageSize: number,
  nextPage: () => void,
  setPageIndex: (index: number) => void,
  onFetchNextPage: () => Promise<number>,
) {
  if (hasLoadedNextPage) {
    nextPage()
    return
  }
  const index = pageIndex + 1
  const nextCount = await onFetchNextPage()
  if (nextCount > index * pageSize) setPageIndex(index)
}
