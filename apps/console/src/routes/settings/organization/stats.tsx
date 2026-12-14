import { IconChevron } from "@sentry/icons/chevron"
import { createFileRoute } from "@tanstack/react-router"
import { Option } from "effect"
import type { TFunction } from "i18next"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/domains/organizations/queries.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { SettingsCard, SettingsPage } from "#/domains/settings/SettingsCard.tsx"
import { USAGE_RANGES, useOrganizationUsage, type UsageRange } from "#/domains/usage/queries.ts"
import { collectProjectRows, collectTotals } from "#/domains/usage/series.ts"
import { UsageCards } from "#/domains/usage/UsageCards.tsx"
import { UsageChart, type UsageTransform } from "#/domains/usage/UsageChart.tsx"
import { UsageProjectsTable } from "#/domains/usage/UsageProjectsTable.tsx"
import { PageHeader } from "#/layout/PageHeader.tsx"
import { pageTitle } from "#/shared/lib/route.ts"
import { QueryState } from "#/shared/query/QueryState.tsx"
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Switch,
} from "@/index.ts"

type StatsSearch = {
  readonly range?: UsageRange
  readonly transform?: UsageTransform
  readonly clientDiscard?: boolean
}

function parseStatsSearch(search: Record<string, unknown>): StatsSearch {
  const range = USAGE_RANGES.find((value) => value === search.range)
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
  head: ({ match }) => ({
    meta: [{ title: pageTitle(match.context.i18n, "settings:usage.title") }],
  }),
  component: OrganizationStatsRoute,
})

function rangeLabel(t: TFunction<"settings">, value: UsageRange) {
  const labels = {
    "24h": t("usage.range.24h"),
    "7d": t("usage.range.7d"),
    "30d": t("usage.range.30d"),
  } satisfies Record<UsageRange, string>
  return labels[value]
}

function transformLabel(t: TFunction<"settings">, value: UsageTransform) {
  const labels = {
    cumulative: t("usage.transform.cumulative"),
    periodic: t("usage.transform.periodic"),
  } satisfies Record<UsageTransform, string>
  return labels[value]
}

function RangeSelect({
  value,
  onChange,
}: {
  readonly value: UsageRange
  readonly onChange: (value: UsageRange) => void
}) {
  const { t } = useTranslation("settings")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="button" render={<Button variant="outline" size="lg" />}>
        <span>{rangeLabel(t, value)}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6}>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next: string) => {
            const range = USAGE_RANGES.find((item) => item === next)
            if (range !== undefined) onChange(range)
          }}
        >
          {USAGE_RANGES.map((range) => (
            <DropdownMenuRadioItem key={range} value={range} closeOnClick>
              {rangeLabel(t, range)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TransformSelect({
  value,
  onChange,
}: {
  readonly value: UsageTransform
  readonly onChange: (value: UsageTransform) => void
}) {
  const { t } = useTranslation("settings")
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-slot="button" render={<Button variant="outline" size="lg" />}>
        <span>{transformLabel(t, value)}</span>
        <IconChevron aria-hidden="true" direction="down" className="size-2.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={6}>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next: string) => {
            if (next === "cumulative" || next === "periodic") onChange(next)
          }}
        >
          <DropdownMenuRadioItem value="cumulative" closeOnClick>
            {t("usage.transform.cumulative")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="periodic" closeOnClick>
            {t("usage.transform.periodic")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function OrganizationStatsRoute() {
  const { t } = useTranslation("settings")
  const organization = useActiveOrganization()
  const projects = useProjects(undefined, { autoSelect: false })
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const range = search.range ?? "24h"
  const transform = search.transform ?? "periodic"
  const clientDiscard = search.clientDiscard ?? false
  const update = (patch: StatsSearch) => {
    void navigate({ search: (previous) => parseStatsSearch({ ...previous, ...patch }) })
  }
  const organizationId = organization.organizationId
  const chart = useOrganizationUsage(organizationId, range, ["outcome", "reason"])
  const table = useOrganizationUsage(organizationId, range, ["project", "outcome"])
  const totals = collectTotals(chart.data?.groups ?? [])
  const rows = collectProjectRows(table.data?.groups ?? [])
  const groups = chart.data?.groups ?? []
  const intervals = chart.data?.intervals ?? []
  const loading = chart.isPending || table.isPending
  const error: unknown = chart.error ?? table.error ?? undefined
  const failed = error !== undefined && error !== null

  return (
    <>
      <PageHeader
        title={t("usage.title")}
        actions={
          <>
            <RangeSelect
              value={range}
              onChange={(next) => {
                update({ range: next })
              }}
            />
            <TransformSelect
              value={transform}
              onChange={(next) => {
                update({ transform: next })
              }}
            />
          </>
        }
      />
      <SettingsPage>
        <UsageCards totals={totals} />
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
            {loading || failed ? (
              <QueryState pending={loading} error={error} onRetry={() => void chart.refetch()} />
            ) : (
              <UsageChart
                groups={groups}
                intervals={intervals}
                intervalSeconds={chart.data?.intervalSeconds ?? 3600}
                transform={transform}
                showClientDiscard={clientDiscard}
              />
            )}
          </div>
        </SettingsCard>
        <SettingsCard title={t("usage.table.title")} description={t("usage.table.description")}>
          {loading || failed ? (
            <QueryState pending={loading} error={error} onRetry={() => void table.refetch()} />
          ) : rows.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">{t("usage.table.empty")}</p>
          ) : (
            <UsageProjectsTable
              rows={rows}
              projects={projects.projects.map((project) => ({
                projectId: project.projectId,
                slug: project.slug,
                platform: Option.getOrUndefined(project.platform),
              }))}
            />
          )}
        </SettingsCard>
      </SettingsPage>
    </>
  )
}
