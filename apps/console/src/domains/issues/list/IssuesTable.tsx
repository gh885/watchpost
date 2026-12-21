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
import { Option, Schema } from "effect"
import type { TFunction } from "i18next"
import { useCallback, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { AssigneeMenu } from "#/domains/issues/controls/AssigneeMenu.tsx"
import { PriorityMenu } from "#/domains/issues/controls/PriorityMenu.tsx"
import { formatIssueShortId, splitIssueHeading } from "#/domains/issues/format.ts"
import type { IssueStatusUpdate } from "#/domains/issues/queries.ts"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { useStoredState } from "#/shared/lib/storage.ts"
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

const READ_LIMIT = 1000
const EMPTY_READ_IDS: readonly string[] = []
const decodeReadIds = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Schema.String)))
const parseReadIds = (raw: Option.Option<string>): readonly string[] =>
  Option.flatMap(raw, decodeReadIds).pipe(Option.getOrElse(() => EMPTY_READ_IDS))
const serializeReadIds = (ids: readonly string[]): string =>
  JSON.stringify(ids.slice(0, READ_LIMIT))

function useIssueReadState(key: string) {
  const [ids, , updateIds] = useStoredState(key, parseReadIds, serializeReadIds, EMPTY_READ_IDS)
  const read = useMemo(() => new Set(ids), [ids])
  const markRead = useCallback(
    (nextIds: string | readonly string[]) => {
      updateIds((previous) => [
        ...new Set([...(typeof nextIds === "string" ? [nextIds] : nextIds), ...previous]),
      ])
    },
    [updateIds],
  )
  return { read, markRead }
}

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

function issueTrendStatus(issue: Issue, periodStart: number, t: TFunction<"issues">): string {
  if (issue.status === "resolved") return t("feed.resolved")
  if (issue.status === "ignored") return t("feed.archived")
  return issue.first_seen >= periodStart ? t("feed.new") : t("feed.ongoing")
}

function createIssueColumns(t: TFunction<"issues">) {
  return columnHelper.columns([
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
              <span data-slot="issue-unread" className="size-2 rounded-full bg-accent-foreground" />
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
        const { heading, message } = splitIssueHeading(issue)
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
    issueCol("age", t("feed.age"), 90, (issue) => <IssueTime seconds={issue.first_seen} first />),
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
            status={issueTrendStatus(issue, meta.periodStart, t)}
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
  ])
}

function clampPagination(value: PaginationState, maxPageIndex: number): PaginationState {
  return value.pageIndex > maxPageIndex
    ? { pageIndex: maxPageIndex, pageSize: value.pageSize }
    : value
}

function toggleIssueSelection(options: {
  readonly selected: readonly string[]
  readonly pageIssues: readonly Issue[]
  readonly id: string
  readonly prevId: string | undefined
  readonly checked: boolean
  readonly shift: boolean
}): readonly string[] {
  const index = options.pageIssues.findIndex((row) => row.id === options.id)
  const prev =
    options.prevId === undefined
      ? -1
      : options.pageIssues.findIndex((row) => row.id === options.prevId)
  const ids =
    options.shift && prev >= 0
      ? options.pageIssues
          .slice(Math.min(index, prev), Math.max(index, prev) + 1)
          .map((row) => row.id)
      : [options.id]
  if (options.checked) return [...new Set([...options.selected, ...ids])]
  const idSet = new Set(ids)
  return options.selected.filter((value) => !idSet.has(value))
}

function IssuesPagination({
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

function shouldIgnoreRowClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  return !(event.target instanceof Element) || event.target.closest(CLICK_IGNORE) !== null
}

function isSelectionModifierClick(event: MouseEvent<HTMLTableRowElement>): boolean {
  return event.shiftKey || event.ctrlKey || event.metaKey
}

function useKeyedPagination(resetKey: string, itemCount: number) {
  const [state, setState] = useState<{
    readonly key: string
    readonly value: PaginationState
  }>({
    key: resetKey,
    value: INITIAL_PAGINATION,
  })
  const raw = state.key === resetKey ? state.value : INITIAL_PAGINATION
  const maxPageIndex = Math.max(0, Math.ceil(itemCount / raw.pageSize) - 1)
  const pagination = useMemo<PaginationState>(
    () => clampPagination(raw, maxPageIndex),
    [raw, maxPageIndex],
  )
  const onPaginationChange = (
    updater: PaginationState | ((prev: PaginationState) => PaginationState),
  ) => {
    setState((prev) => {
      const current = prev.key === resetKey ? prev.value : INITIAL_PAGINATION
      const clamped = clampPagination(current, maxPageIndex)
      const next = typeof updater === "function" ? updater(clamped) : updater
      return { key: resetKey, value: next }
    })
  }
  return { pagination, onPaginationChange }
}

function IssueBatchHeader({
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
  readonly selected: readonly string[]
  readonly selectedSet: ReadonlySet<string>
  readonly busy: boolean
  readonly canMerge: boolean
  readonly projectId: string
  readonly projectSlug: string
  readonly onSelectedChange: (value: readonly string[]) => void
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

function useIssueToggle(
  resetKey: string,
  selected: readonly string[],
  onSelectedChange: (value: readonly string[]) => void,
) {
  const anchor = useRef<{ key: string; id: string | undefined }>({
    key: resetKey,
    id: undefined,
  })
  return (id: string, checked: boolean, shift: boolean, pageIssues: readonly Issue[]) => {
    const prevId = anchor.current.key === resetKey ? anchor.current.id : undefined
    onSelectedChange(toggleIssueSelection({ selected, pageIssues, id, prevId, checked, shift }))
    anchor.current = { key: resetKey, id }
  }
}

async function advancePage(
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

export type IssuesTableProps = {
  readonly issues: readonly Issue[]
  readonly resetKey: string
  readonly selected: readonly string[]
  readonly onSelectedChange: (value: readonly string[]) => void
  readonly trendRange: IssueTrendRange
  readonly onTrendRangeChange: (value: IssueTrendRange) => void
  readonly userId: string | undefined
  readonly onReset: () => void
  readonly project: {
    readonly id: string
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
    readonly onPriorityChange: (issueId: string, priority: IssuePriority) => void
    readonly onAssigneeChange: (issueId: string, assigneeId: string | null) => void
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
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const memberById = useMemo(
    () => new Map(fields.members.map((member) => [member.id, member] as const)),
    [fields.members],
  )
  const toggle = useIssueToggle(resetKey, selected, onSelectedChange)
  const columns = useMemo(() => createIssueColumns(t), [t])

  const table = useTable({
    features,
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
