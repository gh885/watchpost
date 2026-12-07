import { Link } from "@tanstack/react-router"
import { useState, type ReactNode } from "react"
import { cn } from "cn"
import { formatDistanceStrict, formatDistanceToNowStrict, fromUnixTime } from "date-fns"
import { enUS, zhCN } from "date-fns/locale"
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
import type { Issue } from "#/shared/api/client.ts"

const PLACEHOLDER_METRICS = { users: 6, peak: 4, events: 6, priority: "high" } as const

export function IssuesTable({
  rows,
  selected,
  onSelectedChange,
  projectId,
  projectSlug,
}: {
  readonly rows: ReadonlyArray<Issue>
  readonly projectId: string
  readonly projectSlug: string
  readonly selected: ReadonlyArray<string>
  readonly onSelectedChange: (value: ReadonlyArray<string>) => void
}) {
  const { t, i18n } = useTranslation("issues")
  const locale = i18n.language.startsWith("zh") ? zhCN : enUS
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
                onSelectedChange(
                  checked
                    ? [...new Set([...selected, ...rows.map((row) => row.id)])]
                    : selected.filter((id) => !rows.some((row) => row.id === id)),
                )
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
              <span title={t("feed.placeholderData")}>{t("columns.trend")}</span>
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
          {head("users", <span title={t("feed.placeholderData")}>{t("feed.users")}</span>)}
          {head("priority", <span title={t("feed.placeholderData")}>{t("feed.priority")}</span>)}
          {head("assignee", <span title={t("feed.placeholderData")}>{t("feed.assignee")}</span>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((issue) => {
          const separator = issue.title.indexOf(": ")
          const title = separator < 0 ? issue.type : issue.title.slice(0, separator)
          const message = separator < 0 ? issue.title : issue.title.slice(separator + 2)
          const link = (children: ReactNode, className?: string) => (
            <Link
              to="/issues/$issueId"
              params={{ issueId: issue.id }}
              search={{ projectId }}
              className={className}
            >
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
                  {issue.status === "unresolved" && (
                    <span className="w-2 h-2 rounded-full bg-accent-foreground" />
                  )}
                </div>,
              )}
              {cell(
                "issue",
                <>
                  {link(
                    <>
                      <strong className="truncate font-medium">{title}</strong>
                      <span
                        className="console-issue-message relative overflow-hidden text-ellipsis whitespace-nowrap"
                        data-level={issue.level}
                      >
                        {message}
                      </span>
                    </>,
                    "console-issue-summary flex min-w-0 flex-col text-foreground",
                  )}
                  <div className="console-issue-meta flex min-w-0 items-center gap-1 mt-0.75 text-muted-foreground">
                    <ProjectIcon size="sm" />
                    {link(`${projectSlug.toUpperCase()}-${issue.id.slice(0, 8)}`)}
                    <span className="truncate border-l pl-1">
                      {issue.location?.filename ?? "—"}
                    </span>
                  </div>
                </>,
              )}
              {cell(
                "last-seen",
                timeLink(
                  formatDistanceToNowStrict(fromUnixTime(issue.last_seen), {
                    locale,
                    addSuffix: true,
                  }),
                ),
              )}
              {cell(
                "age",
                timeLink(
                  formatDistanceStrict(fromUnixTime(issue.first_seen), new Date(), { locale }),
                ),
              )}
              {cell(
                "trend",
                <div title={t("feed.placeholderData")}>
                  <IssueTrend peak={PLACEHOLDER_METRICS.peak} events={PLACEHOLDER_METRICS.events} />
                </div>,
              )}
              {cell("number", link(issue.count, "text-foreground"))}
              {cell(
                "users",
                <span title={t("feed.placeholderData")}>{PLACEHOLDER_METRICS.users}</span>,
              )}
              {cell(
                "priority",
                <span
                  data-priority={PLACEHOLDER_METRICS.priority}
                  title={t("feed.placeholderData")}
                  className="console-priority rounded-full py-0.75 px-1.5"
                >
                  {t("feed.high")}
                </span>,
              )}
              {cell(
                "assignee",
                <div title={t("feed.placeholderData")}>
                  <AssigneeMenu />
                </div>,
              )}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
