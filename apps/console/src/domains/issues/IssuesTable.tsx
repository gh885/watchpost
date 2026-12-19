import { Link, useNavigate } from "@tanstack/react-router"
import type { Issue, IssuePriority, IssueTrendRange } from "@watchpost/contract"
import { Option } from "effect"
import { useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"

import type { OrganizationMember } from "#/domains/organizations/queries.ts"
import { Checkbox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/index.ts"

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

const CLICK_IGNORE =
  "a,button,input,[role=checkbox],[data-slot=issue-trend-plot],[data-slot=issue-time],[data-slot=issue-count],[role=menu]"

const COLUMNS = [
  { id: "select", width: 32 },
  { id: "issue" },
  { id: "last-seen", width: 102 },
  { id: "age", width: 90 },
  { id: "trend", width: 191 },
  { id: "number", width: 90 },
  { id: "users", width: 90 },
  { id: "priority", width: 90 },
  { id: "assignee", width: 100 },
] as const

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
  readonly onAssigneeChange: (issueId: string, assigneeId: string | null) => void
  readonly platform: string | undefined
}) {
  const { t } = useTranslation("issues")
  const navigate = useNavigate()
  const anchor = useRef<string | undefined>(undefined)
  const { read, markRead } = useIssueReadState(`watchpost.issues.read:${userId}:${projectId}`)
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const allSelected = rows.length > 0 && rows.every((row) => selectedSet.has(row.id))
  const someSelected = rows.some((row) => selectedSet.has(row.id))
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

  return (
    <Table data-density="compact" className="table-fixed">
      <colgroup>
        {COLUMNS.map((column) => (
          <col
            key={column.id}
            data-column={column.id}
            style={"width" in column ? { width: column.width } : undefined}
          />
        ))}
      </colgroup>
      <TableHeader>
        {selected.length > 0 ? (
          <TableRow data-issue-batch-header>
            <TableHead data-column="select">{selectAll}</TableHead>
            <TableHead colSpan={COLUMNS.length - 1}>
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
        ) : (
          <TableRow>
            <TableHead data-column="select">{selectAll}</TableHead>
            <TableHead data-column="issue">{t("columns.issue")}</TableHead>
            <TableHead data-column="last-seen" className="text-right">
              {t("columns.lastSeen")}
            </TableHead>
            <TableHead data-column="age" className="text-right">
              {t("feed.age")}
            </TableHead>
            <TableHead data-column="trend" className="text-right">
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
                        value === "auto"
                          ? trendRange !== "24h"
                          : trendRange === "24h" || period === "24h"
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
            </TableHead>
            <TableHead data-column="number" className="text-right">
              {t("columns.eventCount")}
            </TableHead>
            <TableHead data-column="users" className="text-right">
              {t("feed.users")}
            </TableHead>
            <TableHead data-column="priority" className="text-right">
              {t("feed.priority")}
            </TableHead>
            <TableHead data-column="assignee" className="text-right">
              {t("feed.assignee")}
            </TableHead>
          </TableRow>
        )}
      </TableHeader>
      <TableBody>
        {rows.map((issue) => {
          const isSelected = selectedSet.has(issue.id)
          const { heading, message } = splitIssueTitle(issue.title, issue.type)
          const assigneeId = Option.getOrUndefined(issue.assignee_id)
          return (
            <TableRow
              key={issue.id}
              data-state={isSelected ? "selected" : undefined}
              className="cursor-pointer"
              onClick={(event) => {
                if (!(event.target instanceof Element) || event.target.closest(CLICK_IGNORE)) return
                if (event.shiftKey || event.ctrlKey || event.metaKey) {
                  toggle(issue.id, !isSelected, event.shiftKey)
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
            >
              <TableCell data-column="select">
                <div data-slot="issue-selection" className="flex flex-col items-center gap-2">
                  <Checkbox
                    aria-label={t("feed.selectIssue", { issue: issue.id })}
                    checked={isSelected}
                    onCheckedChange={(checked, details) => {
                      toggle(
                        issue.id,
                        checked,
                        "shiftKey" in details.event && details.event.shiftKey === true,
                      )
                    }}
                  />
                  {!read.has(issue.id) && (
                    <span
                      data-slot="issue-unread"
                      className="size-2 rounded-full bg-accent-foreground"
                    />
                  )}
                </div>
              </TableCell>
              <TableCell data-column="issue">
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
                    <IssuePreview issue={issue} title={heading} projectId={projectId} />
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
              </TableCell>
              <TableCell data-column="last-seen" className="text-right">
                <IssueTime seconds={issue.last_seen} />
              </TableCell>
              <TableCell data-column="age" className="text-right">
                <IssueTime seconds={issue.first_seen} first />
              </TableCell>
              <TableCell data-column="trend" className="text-right">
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
              </TableCell>
              <TableCell data-column="number" className="text-right">
                <IssueCount
                  value={Option.getOrElse(issue.period_count, () => issue.count)}
                  lifetime={issue.count}
                  period={periodLabel}
                />
              </TableCell>
              <TableCell data-column="users" className="text-right">
                <IssueCount
                  value={Option.getOrElse(
                    Option.orElse(issue.period_user_count, () => issue.user_count),
                    () => 0,
                  )}
                  lifetime={Option.getOrElse(issue.user_count, () => 0)}
                  period={periodLabel}
                  users
                />
              </TableCell>
              <TableCell data-column="priority" className="text-right">
                <PriorityMenu
                  priority={issue.priority}
                  disabled={fieldsBusy}
                  onChange={(priority) => {
                    onPriorityChange(issue.id, priority)
                  }}
                />
              </TableCell>
              <TableCell data-column="assignee" className="text-right">
                <AssigneeMenu
                  assigneeId={assigneeId}
                  assignee={assigneeId === undefined ? undefined : memberById.get(assigneeId)}
                  members={members}
                  currentUserId={currentUserId}
                  disabled={fieldsBusy}
                  onAssign={(nextAssigneeId) => {
                    onAssigneeChange(issue.id, nextAssigneeId)
                  }}
                />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
