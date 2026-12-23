import { Link } from "@tanstack/react-router"
import {
  columnSizingFeature,
  createColumnHelper,
  createPaginatedRowModel,
  metaHelper,
  rowPaginationFeature,
  tableFeatures,
} from "@tanstack/react-table"
import type { Issue, IssueId, IssuePriority, IssueTrendRange, ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"
import type { ReactNode } from "react"

import type { OrganizationMember } from "#/auth/organization.ts"
import { AssigneeMenu } from "#/domains/issues/controls/AssigneeMenu.tsx"
import { PriorityMenu } from "#/domains/issues/controls/PriorityMenu.tsx"
import { formatIssueShortId, splitIssueHeading } from "#/domains/issues/format.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { dataTableColumnMeta } from "@/components/data-table/data-table.tsx"
import { Checkbox } from "@/components/ui/checkbox.tsx"

import { IssueCount } from "./IssueCount.tsx"
import { IssuePreview } from "./IssuePreview.tsx"
import { IssueTime } from "./IssueTime.tsx"
import { IssueTrend } from "./IssueTrend.tsx"

export type IssuesTableMeta = {
  readonly projectId: ProjectId
  readonly projectSlug: string
  readonly platform: string | undefined
  readonly selectedSet: ReadonlySet<IssueId>
  readonly read: ReadonlySet<IssueId>
  readonly markRead: (ids: IssueId | readonly IssueId[]) => void
  readonly onSelectedChange: (value: readonly IssueId[]) => void
  readonly onToggle: (
    id: IssueId,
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
  readonly onPriorityChange: (issueId: IssueId, priority: IssuePriority) => void
  readonly onAssigneeChange: (issueId: IssueId, assigneeId: string | null) => void
}

export const issueTableFeatures = tableFeatures({
  columnSizingFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: dataTableColumnMeta,
  tableMeta: metaHelper<IssuesTableMeta>(),
})

const columnHelper = createColumnHelper<typeof issueTableFeatures, Issue>()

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

export function renderSelectAll(
  pageIssues: readonly Issue[],
  selectedSet: ReadonlySet<IssueId>,
  onSelectedChange: (value: readonly IssueId[]) => void,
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

export function createIssueColumns(t: TFunction<"issues">) {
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
