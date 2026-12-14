import { useTranslation } from "react-i18next"

import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import { numberFormat } from "#/shared/lib/intl.ts"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/index.ts"

import type { ProjectUsageRow } from "./series.ts"

export function UsageProjectsTable({
  rows,
  projects,
}: {
  readonly rows: readonly ProjectUsageRow[]
  readonly projects: readonly {
    readonly projectId: string
    readonly slug: string
    readonly platform?: string | undefined
  }[]
}) {
  const { t, i18n } = useTranslation("settings")
  const format = numberFormat(i18n.language)
  const columns = [
    { key: "total", label: t("usage.outcome.total") },
    { key: "accepted", label: t("usage.outcome.accepted") },
    { key: "rateLimited", label: t("usage.outcome.rateLimited") },
    { key: "invalid", label: t("usage.outcome.invalid") },
    { key: "clientDiscard", label: t("usage.outcome.clientDiscard") },
  ] as const

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("usage.table.project")}</TableHead>
          {columns.map((column) => (
            <TableHead key={column.key} className="text-right">
              {column.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const project = projects.find((item) => item.projectId === row.projectId)
          return (
            <TableRow key={row.projectId}>
              <TableCell>
                <span className="flex min-w-0 items-center gap-2">
                  <ProjectIcon platform={project?.platform} />
                  <span className="truncate">{project?.slug ?? row.projectId}</span>
                </span>
              </TableCell>
              {columns.map((column) => (
                <TableCell key={column.key} className="text-right tabular-nums">
                  {format.format(row.totals[column.key])}
                </TableCell>
              ))}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
