import { IconChevron } from "@sentry/icons/chevron"
import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import { Option } from "effect"
import { lazy, Suspense } from "react"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { ProjectIcon } from "#/domains/projects/ProjectIcon.tsx"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { usageQueries, type UsageRange } from "#/domains/usage/queries.ts"
import { parseStatsSearch, type StatsSearch } from "#/domains/usage/search.ts"
import {
  collectProjectRows,
  collectTotals,
  outcomeLabels,
  SUMMARY_KEYS,
} from "#/domains/usage/series.ts"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { numberFormat } from "#/shared/lib/intl.ts"
import { pageTitle } from "#/shared/lib/route.ts"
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

export const Route = createFileRoute("/_app/settings/organization/stats")({
  validateSearch: parseStatsSearch,
  search: {
    middlewares: [stripSearchParams({ range: "24h", transform: "periodic", clientDiscard: false })],
  },
  loaderDeps: ({ search }) => ({ range: search.range ?? "24h" }),
  loader: async ({ context, deps }) => {
    if (context.organizationId === undefined) return
    await Promise.all([
      context.queryClient.query(
        usageQueries.organization(deps.range, ["outcome", "reason"], context.organizationId),
      ),
      context.queryClient.query(
        usageQueries.organization(deps.range, ["project", "outcome"], context.organizationId),
      ),
    ])
  },
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, match.context.i18n.t("settings:usage.title")) }],
  }),
  pendingComponent: OrganizationStatsPending,
  component: OrganizationStatsRoute,
})

function OrganizationStatsPending() {
  return (
    <>
      <div className="flex h-header flex-none items-center justify-between border-b bg-surface px-4">
        <Skeleton className="h-5 w-36" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <SettingsPage>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {SUMMARY_KEYS.map((key) => (
            <div key={key} className="rounded-md border bg-card px-3 py-2.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-2 h-6 w-20" />
            </div>
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-40 w-full" />
      </SettingsPage>
    </>
  )
}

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
  const { t } = useTranslation("settings")
  const { organizationId } = useActiveOrganization()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const range = search.range ?? "24h"
  const transform = search.transform ?? "periodic"
  const clientDiscard = search.clientDiscard ?? false
  const update = (patch: StatsSearch) =>
    void navigate({ search: (prev) => parseStatsSearch({ ...prev, ...patch }), resetScroll: false })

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
      {organizationId === undefined ? null : (
        <OrganizationStatsContent
          organizationId={organizationId}
          range={range}
          transform={transform}
          clientDiscard={clientDiscard}
          onClientDiscardChange={(checked) => {
            update({ clientDiscard: checked })
          }}
        />
      )}
    </>
  )
}

function OrganizationStatsContent({
  organizationId,
  range,
  transform,
  clientDiscard,
  onClientDiscardChange,
}: {
  readonly organizationId: string
  readonly range: UsageRange
  readonly transform: "cumulative" | "periodic"
  readonly clientDiscard: boolean
  readonly onClientDiscardChange: (checked: boolean) => void
}) {
  const { t, i18n } = useTranslation("settings")
  const { projects } = useProjects()
  const chart = useSuspenseQuery(
    usageQueries.organization(range, ["outcome", "reason"], organizationId),
  )
  const table = useSuspenseQuery(
    usageQueries.organization(range, ["project", "outcome"], organizationId),
  )
  const totals = collectTotals(chart.data.groups)
  const rows = collectProjectRows(table.data.groups)
  const format = numberFormat(i18n.language)
  const labels = outcomeLabels(t)

  return (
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
            <Switch checked={clientDiscard} onCheckedChange={onClientDiscardChange} />
          </label>
        }
      >
        <div className="p-4">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <UsageChart
              groups={chart.data.groups}
              intervals={chart.data.intervals}
              intervalSeconds={chart.data.intervalSeconds}
              transform={transform}
              showClientDiscard={clientDiscard}
            />
          </Suspense>
        </div>
      </SettingsCard>
      <SettingsCard title={t("usage.table.title")} description={t("usage.table.description")}>
        {rows.length === 0 ? (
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
  const projectById = new Map<string, (typeof projects)[number]>(
    projects.map((item) => [item.projectId, item] as const),
  )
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
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
