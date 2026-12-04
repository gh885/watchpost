import { Link } from "@tanstack/react-router"
import { useState, type ReactNode } from "react"
import { cn } from "cn"
import { useTranslation } from "react-i18next"

import {
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@watchpost/ui"

import { AssigneeMenu } from "./AssigneeMenu.tsx"
import { IssueTrend } from "./IssueTrend.tsx"
import { ProjectIcon } from "./ProjectIcon.tsx"
import { previewMessage, type PreviewIssue } from "./preview.ts"

export function IssuesTable({
  rows,
  selected,
  onSelectedChange,
}: {
  readonly rows: ReadonlyArray<PreviewIssue>
  readonly selected: ReadonlyArray<string>
  readonly onSelectedChange: (value: ReadonlyArray<string>) => void
}) {
  const { t } = useTranslation("issues")
  const [trendRange, setTrendRange] = useState("14d")
  const allSelected = rows.every((row) => selected.includes(row.id))
  const head = (column: string, children: ReactNode) => (
    <TableHead className={cn(`console-${column}-column`, "text-right")}>{children}</TableHead>
  )
  const cell = (column: string, children: ReactNode) => (
    <TableCell className={cn(`console-${column}-column`, "text-right align-middle text-sm")}>
      {children}
    </TableCell>
  )

  return (
    <Table data-density="compact" className="table-fixed border-collapse">
      <TableHeader className="bg-surface">
        <TableRow>
          {head(
            "select",
            <Checkbox
              aria-label={t("feed.selectAll")}
              checked={rows.length > 0 && allSelected}
              indeterminate={selected.length > 0 && !allSelected}
              onCheckedChange={(checked) =>
                onSelectedChange(checked ? rows.map((row) => row.id) : [])
              }
            />,
          )}
          {head(
            "issue",
            selected.length > 0
              ? t("feed.selected", { count: selected.length })
              : t("columns.issue"),
          )}
          {head("last-seen", t("columns.lastSeen"))}
          {head("age", t("feed.age"))}
          {head(
            "trend",
            <div className="flex items-center justify-between">
              <span>{t("columns.trend")}</span>
              <div className="flex gap-1.5">
                {[
                  ["24h", t("feed.trend24h")],
                  ["14d", t("feed.trend14d")],
                ].map(([range, label]) => (
                  <button
                    key={range}
                    className="text-xs font-normal cursor-pointer data-[active=true]:text-foreground"
                    data-active={trendRange === range}
                    onClick={() => setTrendRange(range)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>,
          )}
          {head("number", t("columns.eventCount"))}
          {head("users", t("feed.users"))}
          {head("priority", t("feed.priority"))}
          {head("assignee", t("feed.assignee"))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((issue, index) => {
          const link = (children: ReactNode, className?: string) => (
            <Link to="/issues/$issueId" params={{ issueId: issue.id }} className={className}>
              {children}
            </Link>
          )
          const timeLink = (label: string) =>
            link(label, "console-time-link text-foreground underline")
          return (
            <TableRow key={issue.id} data-selected={selected.includes(issue.id) || undefined}>
              {cell(
                "select",
                <div className="flex items-center flex-col gap-1.5">
                  <Checkbox
                    aria-label={t("feed.selectIssue", { issue: issue.id })}
                    checked={selected.includes(issue.id)}
                    onCheckedChange={(checked) =>
                      onSelectedChange(
                        checked
                          ? [...selected, issue.id]
                          : selected.filter((id) => id !== issue.id),
                      )
                    }
                  />
                  {index > 0 && <span className="w-2 h-2 rounded-full bg-accent-foreground" />}
                </div>,
              )}
              {cell(
                "issue",
                <>
                  {link(
                    <>
                      <strong className="truncate font-medium">{issue.type}</strong>
                      <span
                        className="console-issue-message relative overflow-hidden text-ellipsis whitespace-nowrap"
                        data-level={issue.level}
                      >
                        {previewMessage(issue.message, t)}
                      </span>
                    </>,
                    "console-issue-summary flex min-w-0 flex-col text-foreground",
                  )}
                  <div className="console-issue-meta flex min-w-0 items-center gap-1 mt-0.75 text-muted-foreground">
                    <ProjectIcon size="sm" />
                    {link(issue.id)}
                    <span className="truncate border-l pl-1">{issue.path}</span>
                  </div>
                </>,
              )}
              {cell("last-seen", timeLink(t("feed.hoursAgo", { count: issue.lastSeen })))}
              {cell(
                "age",
                timeLink(
                  issue.age >= 24
                    ? t("feed.days", { count: 1 })
                    : t("feed.hours", { count: issue.age }),
                ),
              )}
              {cell("trend", <IssueTrend peak={issue.peak} events={issue.events} />)}
              {cell("number", link(issue.events, "text-foreground"))}
              {cell("users", link(issue.users, "text-foreground"))}
              {cell(
                "priority",
                <span
                  data-priority={issue.priority}
                  className="console-priority rounded-full py-0.75 px-1.5"
                >
                  {issue.priority === "high" ? t("feed.high") : t("feed.medium")}
                </span>,
              )}
              {cell("assignee", <AssigneeMenu />)}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
