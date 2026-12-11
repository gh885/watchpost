import { Link, useNavigate } from "@tanstack/react-router"
import { lazy, Suspense, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Option } from "effect"

import {
  Checkbox,
  TableRow,
  TableHead,
  createDataTableColumnHelper,
  DataTable,
  functionalUpdate,
  type RowSelectionState,
} from "@/index.ts"

import { AssigneeMenu } from "./AssigneeMenu.tsx"
import { IssueTime } from "./IssueTime.tsx"
import { IssueCount } from "./IssueCount.tsx"
import { IssuePreview } from "./IssuePreview.tsx"
import { IssueBatchActions } from "./IssueBatchActions.tsx"
import { useIssueReadState } from "./read-state.ts"
import { PriorityMenu } from "./PriorityMenu.tsx"
import { ProjectIcon } from "./ProjectIcon.tsx"
import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import type { Issue, IssuePriority, IssueStatus, IssueTrendRange } from "#/shared/api/client.ts"

const helper = createDataTableColumnHelper<Issue>()
const IssueTrend = lazy(() =>
  import("./IssueTrend.tsx").then((module) => ({ default: module.IssueTrend })),
)

export function IssuesTable({
  rows,
  selected,
  onSelectedChange,
  trendRange,
  onTrendRangeChange,
  batchBusy,
  onBatchStatus,
  onBatchPriority,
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
  readonly onBatchStatus: (value: IssueStatus) => void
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
  const selectedSet = new Set(selected)
  const toggle = (id: string, checked: boolean, shift: boolean) => {
    const index = rows.findIndex((row) => row.id === id)
    const previous = rows.findIndex((row) => row.id === anchor.current)
    const ids =
      shift && previous >= 0
        ? rows.slice(Math.min(index, previous), Math.max(index, previous) + 1).map((row) => row.id)
        : [id]
    const selectedIds = new Set(ids)
    onSelectedChange(
      checked
        ? [...new Set([...selected, ...ids])]
        : selected.filter((value) => !selectedIds.has(value)),
    )
    anchor.current = id
  }
  const selectAll = (
    <Checkbox
      aria-label={t("feed.selectAll")}
      checked={rows.length > 0 && rows.every((row) => selectedSet.has(row.id))}
      indeterminate={
        rows.some((row) => selectedSet.has(row.id)) && !rows.every((row) => selectedSet.has(row.id))
      }
      onCheckedChange={(checked) => {
        onSelectedChange(checked ? rows.map((row) => row.id) : [])
      }}
    />
  )
  const rowSelection: RowSelectionState = {}
  for (const id of selected) rowSelection[id] = true
  const columns = helper.columns([
    helper.display({
      id: "select",
      size: 32,
      enableSorting: false,
      enableHiding: false,
      meta: {
        align: "left",
        columnClassName: "console-select-column",
        headerClassName: "console-select-column",
        cellClassName: "console-select-column",
      },
      header: () => selectAll,
      cell: ({ row }) => (
        <div data-slot="issue-selection">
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
          {!read.has(row.original.id) && <span data-slot="issue-unread" />}
        </div>
      ),
    }),
    helper.accessor("title", {
      header: t("columns.issue"),
      enableSorting: false,
      meta: {
        align: "left",
        flexible: true,
        columnClassName: "console-issue-column",
        headerClassName: "console-issue-column",
        cellClassName: "console-issue-column",
      },
      cell: ({ row }) => {
        const issue = row.original
        const separator = issue.title.indexOf(": ")
        const title = separator < 0 ? issue.type : issue.title.slice(0, separator)
        const message = separator < 0 ? issue.title : issue.title.slice(separator + 2)
        return (
          <div data-slot="issue-summary">
            <Link
              to="/issues/$issueId"
              params={{ issueId: issue.id }}
              search={{ projectId }}
              data-slot="issue-title-link"
              onClick={() => {
                markRead(issue.id)
              }}
              preload="intent"
            >
              <IssuePreview issue={issue} title={title} projectId={projectId} userId={userId} />
            </Link>
            <span data-slot="issue-message" data-level={Option.getOrUndefined(issue.level)}>
              {message}
            </span>
            <div data-slot="issue-meta">
              <ProjectIcon platform={platform} size="sm" />
              <span>{`${projectSlug.toUpperCase()}-${issue.id.slice(0, 8)}`}</span>
              <span data-slot="issue-location">
                {Option.match(issue.location, {
                  onNone: () => "—",
                  onSome: (location) => location.filename ?? "—",
                })}
              </span>
            </div>
          </div>
        )
      },
    }),
    helper.accessor("last_seen", {
      header: t("columns.lastSeen"),
      size: 102,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-last-seen-column",
        headerClassName: "console-last-seen-column",
        cellClassName: "console-last-seen-column",
      },
      cell: ({ row }) => <IssueTime seconds={row.original.last_seen} />,
    }),
    helper.accessor("first_seen", {
      header: t("feed.age"),
      size: 90,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-age-column",
        headerClassName: "console-age-column",
        cellClassName: "console-age-column",
      },
      cell: ({ row }) => <IssueTime seconds={row.original.first_seen} first />,
    }),
    helper.accessor("trend", {
      size: 191,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-trend-column",
        headerClassName: "console-trend-column",
        cellClassName: "console-trend-column",
      },
      header: () => (
        <div data-slot="issue-trend-heading">
          <span>{t("columns.trend")}</span>
          <div>
            {[
              { value: "24h" as const, label: t("feed.trend24h") },
              ...(period === "24h" ? [] : [{ value: "auto" as const, label: period }]),
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={
                  option.value === "auto"
                    ? trendRange !== "24h"
                    : trendRange === "24h" || period === "24h"
                }
                onClick={() => {
                  onTrendRangeChange(option.value)
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      ),
      cell: ({ row }) => (
        <Suspense fallback={<div data-slot="issue-trend" className="h-9" />}>
          <IssueTrend
            trend={Option.getOrElse(row.original.trend, () => [])}
            events={Option.getOrElse(row.original.period_count, () => row.original.count)}
            start={Option.getOrUndefined(row.original.trend_start)}
            interval={Option.getOrUndefined(row.original.trend_interval)}
            status={
              row.original.status === "resolved"
                ? t("feed.resolved")
                : row.original.status === "ignored"
                  ? t("feed.archived")
                  : row.original.first_seen >= periodStart
                    ? t("feed.new")
                    : t("feed.ongoing")
            }
          />
        </Suspense>
      ),
    }),
    helper.accessor("count", {
      header: t("columns.eventCount"),
      size: 90,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-number-column",
        headerClassName: "console-number-column",
        cellClassName: "console-number-column",
      },
      cell: ({ row }) => (
        <IssueCount
          value={Option.getOrElse(row.original.period_count, () => row.original.count)}
          lifetime={row.original.count}
          period={periodLabel}
        />
      ),
    }),
    helper.accessor("user_count", {
      header: t("feed.users"),
      size: 90,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-users-column",
        headerClassName: "console-users-column",
        cellClassName: "console-users-column",
      },
      cell: ({ row }) => (
        <IssueCount
          value={Option.getOrElse(
            Option.orElse(row.original.period_user_count, () => row.original.user_count),
            () => 0,
          )}
          lifetime={Option.getOrElse(row.original.user_count, () => 0)}
          period={periodLabel}
          users
        />
      ),
    }),
    helper.accessor("priority", {
      header: t("feed.priority"),
      size: 90,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-priority-column",
        headerClassName: "console-priority-column",
        cellClassName: "console-priority-column",
      },
      cell: ({ row }) => (
        <PriorityMenu
          priority={row.original.priority}
          disabled={fieldsBusy}
          onChange={(priority) => {
            onPriorityChange(row.original.id, priority)
          }}
        />
      ),
    }),
    helper.accessor("assignee_id", {
      header: t("feed.assignee"),
      size: 100,
      enableSorting: false,
      meta: {
        align: "right",
        columnClassName: "console-assignee-column",
        headerClassName: "console-assignee-column",
        cellClassName: "console-assignee-column",
      },
      cell: ({ row }) => (
        <AssigneeMenu
          assigneeId={row.original.assignee_id}
          members={members}
          currentUserId={currentUserId}
          disabled={fieldsBusy}
          onAssign={(assigneeId) => {
            onAssigneeChange(row.original.id, assigneeId)
          }}
        />
      ),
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
        const target = event.target
        if (
          !(target instanceof Element) ||
          target.closest(
            "a,button,input,[role=checkbox],[data-slot=issue-trend-plot],[data-slot=issue-time],[data-slot=issue-count],[role=menu]",
          )
        )
          return
        if (event.shiftKey || event.ctrlKey || event.metaKey) {
          toggle(row.id, !selected.includes(row.id), event.shiftKey)
          window.getSelection()?.removeAllRanges()
          return
        }
        const selectionText = window.getSelection()?.toString()
        if (selectionText !== undefined && selectionText !== "") return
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
