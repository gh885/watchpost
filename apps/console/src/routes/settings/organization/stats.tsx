import { IconChevron } from "@sentry/icons/chevron"
import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import { lazy, Suspense } from "react"
import { useTranslation } from "react-i18next"

import { ProjectIcon } from "#/domains/issues/ProjectIcon.tsx"
import { ensureConsoleContext, useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import {
  USAGE_RANGES,
  usageQueries,
  useOrganizationUsage,
  type UsageRange,
} from "#/domains/usage/queries.ts"
import {
  collectProjectRows,
  collectTotals,
  outcomeLabels,
  SUMMARY_KEYS,
} from "#/domains/usage/series.ts"
import type { UsageTransform } from "#/domains/usage/UsageChart.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { numberFormat } from "#/shared/lib/intl.ts"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryError } from "#/shared/query/feedback.tsx"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/index.ts"

const UsageChart = lazy(() =>
  import("#/domains/usage/UsageChart.tsx").then((m) => ({ default: m.UsageChart })),
)

type StatsSearch = {
  readonly range?: UsageRange
  readonly transform?: UsageTransform
  readonly clientDiscard?: boolean
}

function parseStatsSearch(search: Record<string, unknown>): StatsSearch {
  const range = USAGE_RANGES.find((v) => v === search.range)
  const transform =
    search.transform === "cumulative" || search.transform === "periodic"
      ? search.transform
      : undefined
  return {
    ...(range === undefined ? {} : { range }),
    ...(transform === undefined ? {} : { transform }),
    ...(search.clientDiscard === "true" ? { clientDiscard: true } : {}),
  }
}

export const Route = createFileRoute("/settings/organization/stats")({
  validateSearch: parseStatsSearch,
  loaderDeps: ({ search }) => ({ range: search.range ?? "24h" }),
  loader: async ({ context, deps }) => {
    const { organizationId } = await ensureConsoleContext(context.queryClient)
    if (organizationId === undefined) return
    await Promise.all([
      context.queryClient.query(
        usageQueries.organization(deps.range, ["outcome", "reason"], organizationId),
      ),
      context.queryClient.query(
        usageQueries.organization(deps.range, ["project", "outcome"], organizationId),
      ),
    ])
  },
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:usage.title") }],
  }),
  component: OrganizationStatsRoute,
})

function RadioDropdown<T extends string>(p: {
  readonly value: T
  readonly options: readonly { readonly value: T; readonly label: string }[]
  readonly align: "start" | "end"
  readonly onChange: (value: T) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="button" render={<Button variant="outline" size="lg" />}>
        <span>{p.options.find((o) => o.value === p.value)?.label}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={p.align} sideOffset={6}>
        <DropdownMenuRadioGroup
          value={p.value}
          onValueChange={(next: string) => {
            const matched = p.options.find((o) => o.value === next)
            if (matched !== undefined) p.onChange(matched.value)
          }}
        >
          {p.options.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value} closeOnClick>
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function OrganizationStatsRoute() {
  const { t, i18n } = useTranslation("settings")
  const { projects } = useProjects()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const range = search.range ?? "24h"
  const transform = search.transform ?? "periodic"
  const clientDiscard = search.clientDiscard ?? false
  const update = (patch: StatsSearch) =>
    void navigate({ search: (prev) => parseStatsSearch({ ...prev, ...patch }) })

  const chart = useOrganizationUsage(range, ["outcome", "reason"])
  const table = useOrganizationUsage(range, ["project", "outcome"])
  const totals = collectTotals(chart.data?.groups ?? [])
  const rows = collectProjectRows(table.data?.groups ?? [])
  const loading = chart.isPending || table.isPending
  const error: unknown = chart.error ?? table.error ?? undefined
  const failed = error !== undefined && error !== null
  const format = numberFormat(i18n.language)
  const labels = outcomeLabels(t)

  return (
    <>
      <PageHeader
        title={t("usage.title")}
        actions={
          <>
            <RadioDropdown
              value={range}
              align="start"
              options={[
                { value: "24h", label: t("usage.range.24h") },
                { value: "7d", label: t("usage.range.7d") },
                { value: "30d", label: t("usage.range.30d") },
              ]}
              onChange={(next) => {
                update({ range: next })
              }}
            />
            <RadioDropdown
              value={transform}
              align="end"
              options={[
                { value: "cumulative", label: t("usage.transform.cumulative") },
                { value: "periodic", label: t("usage.transform.periodic") },
              ]}
              onChange={(next) => {
                update({ transform: next })
              }}
            />
          </>
        }
      />
      <SettingsPage>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {SUMMARY_KEYS.map((key) => (
            <div key={key} className="rounded-md border bg-card px-3 py-2.5">
              <div className="text-xs text-muted-foreground">{labels[key]}</div>
              <div className="mt-1 text-xl font-medium tabular-nums">
                {format.format(totals[key])}
              </div>
            </div>
          ))}
        </div>
        <SettingsCard
          title={t("usage.chart.title")}
          description={t("usage.chart.description")}
          action={
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{t("usage.outcome.clientDiscard")}</span>
              <Switch
                checked={clientDiscard}
                onCheckedChange={(checked) => {
                  update({ clientDiscard: checked })
                }}
              />
            </label>
          }
        >
          <div className="p-4">
            {loading ? (
              <Skeleton className="h-64 w-full" />
            ) : failed ? (
              <QueryError onRetry={() => void chart.refetch()} />
            ) : (
              <Suspense fallback={<div className="h-64" />}>
                <UsageChart
                  groups={chart.data?.groups ?? []}
                  intervals={chart.data?.intervals ?? []}
                  intervalSeconds={chart.data?.intervalSeconds ?? 3600}
                  transform={transform}
                  showClientDiscard={clientDiscard}
                />
              </Suspense>
            )}
          </div>
        </SettingsCard>
        <SettingsCard title={t("usage.table.title")} description={t("usage.table.description")}>
          {loading ? (
            <div className="p-4">
              <Skeleton className="h-24 w-full" />
            </div>
          ) : failed ? (
            <QueryError onRetry={() => void table.refetch()} />
          ) : rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{t("usage.table.empty")}</p>
          ) : (
            <ProjectsUsageTable
              rows={rows}
              projects={projects}
              labels={labels}
              format={format}
              projectHeader={t("usage.table.project")}
            />
          )}
        </SettingsCard>
      </SettingsPage>
    </>
  )
}

function ProjectsUsageTable({
  rows,
  projects,
  labels,
  format,
  projectHeader,
}: {
  readonly rows: ReturnType<typeof collectProjectRows>
  readonly projects: ReturnType<typeof useProjects>["projects"]
  readonly labels: ReturnType<typeof outcomeLabels>
  readonly format: Intl.NumberFormat
  readonly projectHeader: string
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{projectHeader}</TableHead>
          {SUMMARY_KEYS.map((key) => (
            <TableHead key={key} className="text-right">
              {labels[key]}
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
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
