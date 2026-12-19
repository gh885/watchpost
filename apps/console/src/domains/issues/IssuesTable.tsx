import { Link, useNavigate } from "@tanstack/react-router"
import { Option } from "effect"
import { useMemo, useRef, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import type { Issue, IssuePriority, IssueTrendRange } from "#/shared/api/client.ts"
import {
  Checkbox,
  createDataTableColumnHelper,
  DataTable,
  functionalUpdate,
  TableHead,
  TableRow,
  type RowSelectionState,
} from "@/index.ts"

import { AssigneeMenu } from "./AssigneeMenu.tsx"
import { IssueBatchActions } from "./IssueBatchActions.tsx"
import { IssueCount } from "./IssueCount.tsx"
import { IssuePreview } from "./IssuePreview.tsx"
import { IssueTime } from "./IssueTime.tsx"
import { IssueTrend } from "./IssueTrend.tsx"
import { PriorityMenu } from "./PriorityMenu.tsx"
import { ProjectIcon } from "./ProjectIcon.tsx"
import type { IssueStatusUpdate } from "./queries.ts"
import { useIssueReadState } from "./read-state.ts"

const helper = createDataTableColumnHelper<Issue>()
const CLICK_IGNORE =
  "a,button,input,[role=checkbox],[data-slot=issue-trend-plot],[data-slot=issue-time],[data-slot=issue-count],[role=menu]"

const colMeta = (className: string, align: "left" | "right" = "right", flexible = false) => ({
  align,
  ...(flexible ? { flexible: true } : {}),
  columnClassName: className,
  headerClassName: className,
  cellClassName: className,
})

const rightCol = <K extends keyof Issue>(
  accessor: K,
  header: string,
  size: number,
  className: string,
  cell: (issue: Issue) => ReactNode,
) =>
  helper.accessor(accessor, {
    header,
    size,
    enableSorting: false,
    meta: colMeta(className),
    cell: ({ row }) => cell(row.original),
  })

export function splitIssueTitle(
  title: string,
  fallbackHeading?: string,
): { readonly heading: string; readonly message: string | undefined } {
  const sep = title.indexOf(": ")
  if (sep < 0)
    return fallbackHeading === undefined
      ? { heading: title, message: undefined }
      : { heading: fallbackHeading, message: title }
  return { heading: title.slice(0, sep), message: title.slice(sep + 2) }
}

export function IssuesTable({
  rows,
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
  readonly rows: readonly Issue[]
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
  readonly onAssigneeChange: (issueId: string, assigneeId: Option.Option<string>) => void
  readonly platform: string | undefined
}) {
  const { t } = useTranslation("issues")
  const navigate = useNavigate()
  const anchor = useRef<string | undefined>(undefined)
  const { read, markRead } = useIssueReadState(`watchpost.issues.read:${userId}:${projectId}`)
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const allSelected = rows.length > 0 && rows.every((row) => selectedSet.has(row.id))
  const someSelected = rows.some((row) => selectedSet.has(row.id))
  const rowSelection = useMemo<RowSelectionState>(
    () => Object.fromEntries(selected.map((id) => [id, true])),
    [selected],
  )
  const memberById = useMemo(
    () => new Map(members.map((member) => [member.id, member] as const)),
    [members],
  )

  const toggle = (id: string, checked: boolean, shift: boolean) => {
    const index = rows.findIndex((row) => row.id === id)
    const prev = rows.findIndex((row) => row.id === anchor.current)
    const ids =
      shift && prev >= 0
        ? rows.slice(Math.min(index, prev), Math.max(index, prev) + 1).map((row) => row.id)
        : [id]
    const idSet = new Set(ids)
    onSelectedChange(
      checked ? [...new Set([...selected, ...ids])] : selected.filter((v) => !idSet.has(v)),
    )
    anchor.current = id
  }

  const selectAll = (
    <Checkbox
      aria-label={t("feed.selectAll")}
      checked={allSelected}
      indeterminate={someSelected && !allSelected}
      onCheckedChange={(checked) => {
        onSelectedChange(checked ? rows.map((row) => row.id) : [])
      }}
    />
  )

  const columns = helper.columns([
    helper.display({
      id: "select",
      size: 32,
      enableSorting: false,
      meta: colMeta("console-select-column", "left"),
      header: () => selectAll,
      cell: ({ row }) => (
        <div data-slot="issue-selection" className="flex flex-col items-center gap-2">
          <Checkbox
            aria-label={t("feed.selectIssue", { issue: row.original.id })}
            checked={row.getIsSelected()}
            onCheckedChange={(checked, details) => {
              toggle(
                row.original.id,
                checked,
                "shiftKey" in details.event && details.event.shiftKey === true,
              )
            }}
          />
          {!read.has(row.original.id) && (
            <span data-slot="issue-unread" className="size-2 rounded-full bg-accent-foreground" />
          )}
        </div>
      ),
    }),
    helper.accessor("title", {
      header: t("columns.issue"),
      enableSorting: false,
      meta: colMeta("console-issue-column", "left", true),
      cell: ({ row: { original: issue } }) => {
        const { heading, message } = splitIssueTitle(issue.title, issue.type)
        return (
          <div data-slot="issue-summary" className="flex min-w-0 flex-col">
            <Link
              to="/issues/$issueId"
              params={{ issueId: issue.id }}
              search={{ projectId }}
              data-slot="issue-title-link"
              className="block w-fit max-w-full truncate text-foreground"
              onClick={() => {
                markRead(issue.id)
              }}
              preload="intent"
            >
              <IssuePreview issue={issue} title={heading} projectId={projectId} userId={userId} />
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
              <ProjectIcon platform={platform} size="sm" />
              <span className="truncate">{`${projectSlug.toUpperCase()}-${issue.id.slice(0, 8)}`}</span>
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
    rightCol("last_seen", t("columns.lastSeen"), 102, "console-last-seen-column", (issue) => (
      <IssueTime seconds={issue.last_seen} />
    )),
    rightCol("first_seen", t("feed.age"), 90, "console-age-column", (issue) => (
      <IssueTime seconds={issue.first_seen} first />
    )),
    helper.accessor("trend", {
      size: 191,
      enableSorting: false,
      meta: colMeta("console-trend-column"),
      header: () => (
        <div data-slot="issue-trend-heading" className="flex items-center justify-between">
          <span>{t("columns.trend")}</span>
          <div className="flex gap-2">
            {(
              [
                ["24h", t("feed.trend24h")],
                ...(period === "24h" ? [] : ([["auto", period]] as const)),
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="cursor-pointer border-0 bg-transparent p-0 font-normal text-muted-foreground aria-pressed:text-foreground"
                aria-pressed={
                  value === "auto" ? trendRange !== "24h" : trendRange === "24h" || period === "24h"
                }
                onClick={() => {
                  onTrendRangeChange(value)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ),
      cell: ({ row: { original: issue } }) => (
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
                : issue.first_seen >= periodStart
                  ? t("feed.new")
                  : t("feed.ongoing")
          }
        />
      ),
    }),
    rightCol("count", t("columns.eventCount"), 90, "console-number-column", (issue) => (
      <IssueCount
        value={Option.getOrElse(issue.period_count, () => issue.count)}
        lifetime={issue.count}
        period={periodLabel}
      />
    )),
    rightCol("user_count", t("feed.users"), 90, "console-users-column", (issue) => (
      <IssueCount
        value={Option.getOrElse(
          Option.orElse(issue.period_user_count, () => issue.user_count),
          () => 0,
        )}
        lifetime={Option.getOrElse(issue.user_count, () => 0)}
        period={periodLabel}
        users
      />
    )),
    rightCol("priority", t("feed.priority"), 90, "console-priority-column", (issue) => (
      <PriorityMenu
        priority={issue.priority}
        disabled={fieldsBusy}
        onChange={(priority) => {
          onPriorityChange(issue.id, priority)
        }}
      />
    )),
    rightCol("assignee_id", t("feed.assignee"), 100, "console-assignee-column", (issue) => {
      const id = Option.getOrUndefined(issue.assignee_id)
      return (
        <AssigneeMenu
          assigneeId={issue.assignee_id}
          assignee={id === undefined ? undefined : memberById.get(id)}
          members={members}
          currentUserId={currentUserId}
          disabled={fieldsBusy}
          onAssign={(assigneeId) => {
            onAssigneeChange(issue.id, assigneeId)
          }}
        />
      )
    }),
  ])

  return (
    <DataTable
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      manualSorting
      manualPagination
      density="compact"
      fixedLayout
      renderHeader={
        selected.length > 0
          ? () => (
              <TableRow data-issue-batch-header>
                <TableHead className="console-select-column">{selectAll}</TableHead>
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
            )
          : undefined
      }
      onRowClick={(row, event) => {
        if (!(event.target instanceof Element) || event.target.closest(CLICK_IGNORE)) return
        if (event.shiftKey || event.ctrlKey || event.metaKey) {
          toggle(row.id, !selectedSet.has(row.id), event.shiftKey)
          window.getSelection()?.removeAllRanges()
          return
        }
        if ((window.getSelection()?.toString() ?? "") !== "") return
        markRead(row.id)
        void navigate({
          to: "/issues/$issueId",
          params: { issueId: row.id },
          search: { projectId },
        })
      }}
      rowSelection={rowSelection}
      onRowSelectionChange={(updater) => {
        const next = functionalUpdate(updater, rowSelection)
        onSelectedChange(Object.keys(next).filter((id) => next[id]))
      }}
    />
  )
}
