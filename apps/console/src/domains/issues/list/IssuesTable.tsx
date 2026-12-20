import { IconChevron } from "@sentry/icons/chevron"
import { Link, useNavigate } from "@tanstack/react-router"
import {
  columnSizingFeature,
  createColumnHelper,
  createPaginatedRowModel,
  metaHelper,
  rowPaginationFeature,
  tableFeatures,
  useTable,
  type PaginationState,
} from "@tanstack/react-table"
import type { Issue, IssuePriority, IssueTrendRange } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { AssigneeMenu } from "#/domains/issues/controls/AssigneeMenu.tsx"
import { PriorityMenu } from "#/domains/issues/controls/PriorityMenu.tsx"
import { formatIssueShortId, splitIssueTitle } from "#/domains/issues/format.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import {
  Button,
  Checkbox,
  DataTable,
  dataTableColumnMeta,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  Pagination,
  PaginationContent,
  PaginationItem,
  TableHead,
  TableRow,
} from "@/index.ts"

import { IssueBatchActions } from "./IssueBatchActions.tsx"
import { IssueCount } from "./IssueCount.tsx"
import { IssuePreview } from "./IssuePreview.tsx"
import { IssueTime } from "./IssueTime.tsx"
import { IssueTrend } from "./IssueTrend.tsx"
import { useIssueReadState } from "./read-state.ts"

const PAGE_SIZE = 50
const INITIAL_PAGINATION: PaginationState = { pageIndex: 0, pageSize: PAGE_SIZE }

const CLICK_IGNORE =
  "a,button,input,[role=checkbox],[data-slot=issue-trend-plot],[data-slot=issue-time],[data-slot=issue-count],[role=menu]"

type IssuesTableMeta = {
  readonly projectId: string
  readonly projectSlug: string
  readonly platform: string | undefined
  readonly selectedSet: ReadonlySet<string>
  readonly read: ReadonlySet<string>
  readonly markRead: (ids: string | readonly string[]) => void
  readonly onSelectedChange: (value: readonly string[]) => void
  readonly onToggle: (
    id: string,
    checked: boolean,
    shift: boolean,
    pageIssues: readonly Issue[],
  ) => void
  readonly period: string
  readonly periodStart: number
  readonly periodLabel: string
  readonly trendRange: IssueTrendRange
  readonly onTrendRangeChange: (value: IssueTrendRange) => void
  readonly members: readonly OrganizationMember[]
  readonly memberById: ReadonlyMap<string, OrganizationMember>
  readonly currentUserId: string | undefined
  readonly fieldsBusy: boolean
  readonly onPriorityChange: (issueId: string, priority: IssuePriority) => void
  readonly onAssigneeChange: (issueId: string, assigneeId: string | null) => void
}

const features = tableFeatures({
  columnSizingFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: dataTableColumnMeta,
  tableMeta: metaHelper<IssuesTableMeta>(),
})

const columnHelper = createColumnHelper<typeof features, Issue>()

function issueCol(
  id: string,
  header: string,
  size: number,
  render: (issue: Issue, meta: IssuesTableMeta) => ReactNode,
) {
  return columnHelper.display({
    id,
    size,
    header,
    meta: { align: "right" },
    cell: ({ row, table }) => {
      const meta = table.options.meta
      return meta === undefined ? null : render(row.original, meta)
    },
  })
}

function renderSelectAll(
  pageIssues: readonly Issue[],
  selectedSet: ReadonlySet<string>,
  onSelectedChange: (value: readonly string[]) => void,
  label: string,
) {
  const allSelected =
    pageIssues.length > 0 && pageIssues.every((issue) => selectedSet.has(issue.id))
  const someSelected = pageIssues.some((issue) => selectedSet.has(issue.id))
  return (
    <Checkbox
      aria-label={label}
      checked={allSelected}
      indeterminate={someSelected && !allSelected}
      onCheckedChange={(checked) => {
        onSelectedChange(checked ? pageIssues.map((issue) => issue.id) : [])
      }}
    />
  )
}

export function IssuesTable({
  issues,
  resetKey,
  hasNextPage,
  isFetchingNextPage,
  onFetchNextPage,
  onReset,
  selected,
  onSelectedChange,
  trendRange,
  onTrendRangeChange,
  batchBusy,
  onBatchStatus,
  onBatchPriority,
  onBatchMerge,
  period,
  periodStart,
  periodLabel,
  userId,
  members,
  currentUserId,
  fieldsBusy,
  onPriorityChange,
  onAssigneeChange,
  platform,
  projectId,
  projectSlug,
}: {
  readonly issues: readonly Issue[]
  readonly resetKey: string
  readonly hasNextPage: boolean
  readonly isFetchingNextPage: boolean
  readonly onFetchNextPage: () => Promise<number>
  readonly onReset: () => void
  readonly projectId: string
  readonly projectSlug: string
  readonly selected: readonly string[]
  readonly onSelectedChange: (value: readonly string[]) => void
  readonly trendRange: IssueTrendRange
  readonly onTrendRangeChange: (value: IssueTrendRange) => void
  readonly period: string
  readonly periodStart: number
  readonly periodLabel: string
  readonly userId: string | undefined
  readonly onBatchPriority: (value: IssuePriority) => void
  readonly batchBusy: boolean
  readonly onBatchStatus: (value: IssueStatusUpdate) => void
  readonly onBatchMerge: () => void
  readonly members: readonly OrganizationMember[]
  readonly currentUserId: string | undefined
  readonly fieldsBusy: boolean
  readonly onPriorityChange: (issueId: string, priority: IssuePriority) => void
  readonly onAssigneeChange: (issueId: string, assigneeId: string | null) => void
  readonly platform: string | undefined
}) {
  const { t } = useTranslation("issues")
  const navigate = useNavigate()
  const anchor = useRef<{ key: string; id: string | undefined }>({
    key: resetKey,
    id: undefined,
  })
  const [paginationState, setPaginationState] = useState<{
    readonly key: string
    readonly value: PaginationState
  }>({
    key: resetKey,
    value: INITIAL_PAGINATION,
  })
  const { read, markRead } = useIssueReadState(`watchpost.issues.read:${userId}:${projectId}`)
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const memberById = useMemo(
    () => new Map(members.map((member) => [member.id, member] as const)),
    [members],
  )

  const rawPagination =
    paginationState.key === resetKey ? paginationState.value : INITIAL_PAGINATION
  const maxPageIndex = Math.max(0, Math.ceil(issues.length / rawPagination.pageSize) - 1)
  const pagination = useMemo<PaginationState>(
    () =>
      rawPagination.pageIndex > maxPageIndex
        ? { pageIndex: maxPageIndex, pageSize: rawPagination.pageSize }
        : rawPagination,
    [rawPagination, maxPageIndex],
  )

  const toggle = (id: string, checked: boolean, shift: boolean, pageIssues: readonly Issue[]) => {
    const prevId = anchor.current.key === resetKey ? anchor.current.id : undefined
    const index = pageIssues.findIndex((row) => row.id === id)
    const prev = prevId === undefined ? -1 : pageIssues.findIndex((row) => row.id === prevId)
    const ids =
      shift && prev >= 0
        ? pageIssues.slice(Math.min(index, prev), Math.max(index, prev) + 1).map((row) => row.id)
        : [id]
    const idSet = new Set(ids)
    onSelectedChange(
      checked ? [...new Set([...selected, ...ids])] : selected.filter((v) => !idSet.has(v)),
    )
    anchor.current = { key: resetKey, id }
  }

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.display({
          id: "select",
          size: 32,
          header: ({ table }) => {
            const meta = table.options.meta
            if (meta === undefined) return null
            return renderSelectAll(
              table.getRowModel().rows.map((row) => row.original),
              meta.selectedSet,
              meta.onSelectedChange,
              t("feed.selectAll"),
            )
          },
          cell: ({ row, table }) => {
            const meta = table.options.meta
            if (meta === undefined) return null
            const issue = row.original
            return (
              <div data-slot="issue-selection" className="flex flex-col items-center gap-2">
                <Checkbox
                  aria-label={t("feed.selectIssue", { issue: issue.id })}
                  checked={meta.selectedSet.has(issue.id)}
                  onCheckedChange={(checked, details) => {
                    meta.onToggle(
                      issue.id,
                      checked,
                      "shiftKey" in details.event && details.event.shiftKey === true,
                      table.getRowModel().rows.map((item) => item.original),
                    )
                  }}
                />
                {!meta.read.has(issue.id) && (
                  <span
                    data-slot="issue-unread"
                    className="size-2 rounded-full bg-accent-foreground"
                  />
                )}
              </div>
            )
          },
        }),
        columnHelper.display({
          id: "issue",
          header: t("columns.issue"),
          meta: { flexible: true },
          cell: ({ row, table }) => {
            const meta = table.options.meta
            if (meta === undefined) return null
            const issue = row.original
            const { heading, message } = splitIssueTitle(issue.title, issue.type)
            return (
              <div data-slot="issue-summary" className="flex min-w-0 flex-col">
                <Link
                  to="/issues/$issueId"
                  params={{ issueId: issue.id }}
                  search={{ projectId: meta.projectId }}
                  data-slot="issue-title-link"
                  className="block w-fit max-w-full truncate text-foreground"
                  onClick={() => {
                    meta.markRead(issue.id)
                  }}
                  preload="intent"
                >
                  <IssuePreview issue={issue} title={heading} projectId={meta.projectId} />
                </Link>
                <span
                  data-slot="issue-message"
                  data-level={Option.getOrUndefined(issue.level)}
                  className="relative truncate"
                >
                  {message}
                </span>
                <div
                  data-slot="issue-meta"
                  className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
                >
                  <ProjectIcon platform={meta.platform} size="sm" />
                  <span className="truncate">{formatIssueShortId(meta.projectSlug, issue.id)}</span>
                  <span
                    data-slot="issue-location"
                    className="min-w-0 truncate border-l border-border-muted pl-1"
                  >
                    {Option.getOrUndefined(issue.location)?.filename ?? "—"}
                  </span>
                </div>
              </div>
            )
          },
        }),
        issueCol("last-seen", t("columns.lastSeen"), 102, (issue) => (
          <IssueTime seconds={issue.last_seen} />
        )),
        issueCol("age", t("feed.age"), 90, (issue) => (
          <IssueTime seconds={issue.first_seen} first />
        )),
        columnHelper.display({
          id: "trend",
          size: 191,
          meta: { align: "right" },
          header: ({ table }) => {
            const meta = table.options.meta
            if (meta === undefined) return null
            return (
              <div data-slot="issue-trend-heading" className="flex items-center justify-between">
                <span>{t("columns.trend")}</span>
                <div className="flex gap-2">
                  {(
                    [
                      ["24h", t("feed.trend24h")],
                      ...(meta.period === "24h" ? [] : ([["auto", meta.period]] as const)),
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="cursor-pointer border-0 bg-transparent p-0 font-normal text-muted-foreground aria-pressed:text-foreground"
                      aria-pressed={
                        value === "auto"
                          ? meta.trendRange !== "24h"
                          : meta.trendRange === "24h" || meta.period === "24h"
                      }
                      onClick={() => {
                        meta.onTrendRangeChange(value)
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )
          },
          cell: ({ row, table }) => {
            const meta = table.options.meta
            if (meta === undefined) return null
            const issue = row.original
            return (
              <IssueTrend
                trend={Option.getOrElse(issue.trend, () => [])}
                events={Option.getOrElse(issue.period_count, () => issue.count)}
                start={Option.getOrUndefined(issue.trend_start)}
                interval={Option.getOrUndefined(issue.trend_interval)}
                status={
                  issue.status === "resolved"
                    ? t("feed.resolved")
                    : issue.status === "ignored"
                      ? t("feed.archived")
                      : issue.first_seen >= meta.periodStart
                        ? t("feed.new")
                        : t("feed.ongoing")
                }
              />
            )
          },
        }),
        issueCol("number", t("columns.eventCount"), 90, (issue, meta) => (
          <IssueCount
            value={Option.getOrElse(issue.period_count, () => issue.count)}
            lifetime={issue.count}
            period={meta.periodLabel}
          />
        )),
        issueCol("users", t("feed.users"), 90, (issue, meta) => (
          <IssueCount
            value={Option.getOrElse(
              Option.orElse(issue.period_user_count, () => issue.user_count),
              () => 0,
            )}
            lifetime={Option.getOrElse(issue.user_count, () => 0)}
            period={meta.periodLabel}
            users
          />
        )),
        issueCol("priority", t("feed.priority"), 90, (issue, meta) => (
          <PriorityMenu
            priority={issue.priority}
            disabled={meta.fieldsBusy}
            onChange={(priority) => {
              meta.onPriorityChange(issue.id, priority)
            }}
          />
        )),
        issueCol("assignee", t("feed.assignee"), 100, (issue, meta) => {
          const assigneeId = Option.getOrUndefined(issue.assignee_id)
          return (
            <AssigneeMenu
              assigneeId={assigneeId}
              assignee={assigneeId === undefined ? undefined : meta.memberById.get(assigneeId)}
              members={meta.members}
              currentUserId={meta.currentUserId}
              disabled={meta.fieldsBusy}
              onAssign={(nextAssigneeId) => {
                meta.onAssigneeChange(issue.id, nextAssigneeId)
              }}
            />
          )
        }),
      ]),
    [t],
  )

  const table = useTable({
    features,
    columns,
    data: issues,
    getRowId: (issue) => issue.id,
    autoResetPageIndex: false,
    state: { pagination },
    onPaginationChange: (updater) => {
      setPaginationState((prev) => {
        const current = prev.key === resetKey ? prev.value : INITIAL_PAGINATION
        const clamped =
          current.pageIndex > maxPageIndex
            ? { pageIndex: maxPageIndex, pageSize: current.pageSize }
            : current
        const next = typeof updater === "function" ? updater(clamped) : updater
        return { key: resetKey, value: next }
      })
    },
    meta: {
      projectId,
      projectSlug,
      platform,
      selectedSet,
      read,
      markRead,
      onSelectedChange,
      onToggle: toggle,
      period,
      periodStart,
      periodLabel,
      trendRange,
      onTrendRangeChange,
      members,
      memberById,
      currentUserId,
      fieldsBusy,
      onPriorityChange,
      onAssigneeChange,
    },
  })

  const { pageIndex, pageSize } = table.state.pagination
  const visibleRows = table.getRowModel().rows
  const visibleIssues = visibleRows.map((row) => row.original)
  const total = table.getRowCount()
  const hasLoadedNextPage = table.getCanNextPage()

  async function nextPage() {
    if (hasLoadedNextPage) {
      table.nextPage()
      return
    }
    const index = pageIndex + 1
    const nextCount = await onFetchNextPage()
    if (nextCount > index * pageSize) table.setPageIndex(index)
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
              <TableRow data-issue-batch-header>
                <TableHead data-column="select">
                  {renderSelectAll(
                    visibleIssues,
                    selectedSet,
                    onSelectedChange,
                    t("feed.selectAll"),
                  )}
                </TableHead>
                <TableHead colSpan={columns.length - 1}>
                  <IssueBatchActions
                    busy={batchBusy || fieldsBusy}
                    selected={selected}
                    projectId={projectId}
                    projectSlug={projectSlug}
                    onStatus={onBatchStatus}
                    onPriority={onBatchPriority}
                    onMerge={onBatchMerge}
                    onClear={() => {
                      onSelectedChange([])
                    }}
                    onMarkRead={() => {
                      markRead(selected)
                      onSelectedChange([])
                    }}
                  />
                </TableHead>
              </TableRow>
            ) : undefined
          }
          isRowSelected={(row) => selectedSet.has(row.original.id)}
          onRowClick={(row, event) => {
            if (!(event.target instanceof Element) || event.target.closest(CLICK_IGNORE)) return
            const issue = row.original
            if (event.shiftKey || event.ctrlKey || event.metaKey) {
              toggle(issue.id, !selectedSet.has(issue.id), event.shiftKey, visibleIssues)
              window.getSelection()?.removeAllRanges()
              return
            }
            if ((window.getSelection()?.toString() ?? "") !== "") return
            markRead(issue.id)
            void navigate({
              to: "/issues/$issueId",
              params: { issueId: issue.id },
              search: { projectId },
            })
          }}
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
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-muted-foreground">
        <span />
        <div className="flex items-center gap-4">
          <span>
            {hasNextPage
              ? t("feed.paginationLoaded", {
                  start: visibleRows.length > 0 ? pageIndex * pageSize + 1 : 0,
                  end: pageIndex * pageSize + visibleRows.length,
                  count: total,
                })
              : t("feed.pagination", {
                  start: visibleRows.length > 0 ? pageIndex * pageSize + 1 : 0,
                  end: pageIndex * pageSize + visibleRows.length,
                  total,
                })}
          </span>
          <Pagination className="mx-0 w-auto justify-end">
            <PaginationContent>
              <PaginationItem>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t("feed.previous")}
                  disabled={!table.getCanPreviousPage() || isFetchingNextPage}
                  onClick={() => {
                    table.previousPage()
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
                  disabled={(!hasLoadedNextPage && !hasNextPage) || isFetchingNextPage}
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
  )
}
