import { Link } from "@tanstack/react-router"
import type { ProjectId, ProjectListItem } from "@watchpost/contract"
import { Option } from "effect"
import { useTranslation } from "react-i18next"

import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { buttonVariants } from "@/components/ui/button.tsx"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card.tsx"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table.tsx"

import type { UsageCategory } from "./queries.ts"
import { SUMMARY_KEYS, summaryLabel, type ProjectUsageRow, type UsageTotals } from "./series.ts"

export function UsageSummaryCards({
  totals,
  category,
  format,
}: {
  readonly totals: UsageTotals
  readonly category: UsageCategory
  readonly format: Intl.NumberFormat
}) {
  const { t } = useTranslation("settings")
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {SUMMARY_KEYS.map((key) => (
        <Card key={key} size="sm">
          <CardHeader>
            <CardDescription>{summaryLabel(t, category, key)}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-medium tabular-nums">{format.format(totals[key])}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

export function ProjectsUsageTable({
  rows,
  projects,
  category,
  format,
}: {
  readonly rows: readonly ProjectUsageRow[]
  readonly projects: readonly ProjectListItem[]
  readonly category: UsageCategory
  readonly format: Intl.NumberFormat
}) {
  const { t } = useTranslation("settings")
  const projectById = new Map<ProjectId, ProjectListItem>(
    projects.map((item) => [item.projectId, item] as const),
  )
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("usage.table.project")}</TableHead>
          {SUMMARY_KEYS.map((key) => (
            <TableHead key={key} className="text-right">
              {summaryLabel(t, category, key)}
            </TableHead>
          ))}
          <TableHead className="text-right">{t("usage.table.actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const project = projectById.get(row.projectId)
          return (
            <TableRow key={row.projectId}>
              <TableCell>
                <span className="flex min-w-0 items-center gap-2">
                  <ProjectIcon
                    platform={project ? Option.getOrUndefined(project.platform) : undefined}
                  />
                  <span className="truncate">{project?.slug ?? row.projectId}</span>
                </span>
              </TableCell>
              {SUMMARY_KEYS.map((key) => (
                <TableCell key={key} className="text-right tabular-nums">
                  {format.format(row.totals[key])}
                </TableCell>
              ))}
              <TableCell className="text-right">
                <span className="inline-flex items-center justify-end gap-1.5">
                  <Link
                    to="/performance"
                    search={{ projectId: row.projectId }}
                    data-slot="button"
                    data-variant="outline"
                    className={buttonVariants({ variant: "outline", size: "xs" })}
                  >
                    {t("usage.table.viewPerformance")}
                  </Link>
                  <Link
                    to="/settings/projects/$projectId/quotas"
                    params={{ projectId: row.projectId }}
                    data-slot="button"
                    data-variant="outline"
                    className={buttonVariants({ variant: "outline", size: "xs" })}
                  >
                    {t("usage.table.quotas")}
                  </Link>
                </span>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
