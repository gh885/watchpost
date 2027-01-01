import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, stripSearchParams } from "@tanstack/react-router"
import type { OrganizationId } from "@watchpost/contract"
import { lazy, Suspense, useId } from "react"
import { useTranslation } from "react-i18next"

import { useActiveOrganization } from "#/auth/organization.ts"
import { useProjects } from "#/domains/projects/queries.ts"
import { ProjectsUsageTable, UsageSummaryCards } from "#/domains/usage/ProjectsUsageTable.tsx"
import { usageQueries, type UsageCategory, type UsageRange } from "#/domains/usage/queries.ts"
import { parseStatsSearch, type StatsSearch, type UsageTransform } from "#/domains/usage/search.ts"
import {
  categoryLabel,
  collectProjectRows,
  collectTotals,
  SUMMARY_KEYS,
} from "#/domains/usage/series.ts"
import { numberFormat } from "#/shared/format.ts"
import { pageHead } from "#/shared/router/route.ts"
import { PageHeader } from "@/components/page-header.tsx"
import { RadioDropdown } from "@/components/radio-dropdown.tsx"
import { SettingsCard, SettingsPage } from "@/components/settings-card.tsx"
import { Label } from "@/components/ui/label.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { Switch } from "@/components/ui/switch.tsx"

const UsageChart = lazy(() =>
  import("#/domains/usage/UsageChart.tsx").then((m) => ({ default: m.UsageChart })),
)

export const Route = createFileRoute("/_app/settings/organization/stats")({
  validateSearch: parseStatsSearch,
  search: {
    middlewares: [
      stripSearchParams({
        range: "24h",
        transform: "periodic",
        clientDiscard: false,
        category: "error",
      }),
    ],
  },
  loaderDeps: ({ search }) => ({
    range: search.range ?? "24h",
    category: search.category ?? "error",
  }),
  loader: async ({ context, deps }) => {
    if (context.organizationId === undefined) return
    await Promise.all([
      context.queryClient.query(
        usageQueries.organization(
          deps.range,
          ["outcome", "reason"],
          context.organizationId,
          deps.category,
        ),
      ),
      context.queryClient.query(
        usageQueries.organization(
          deps.range,
          ["project", "outcome"],
          context.organizationId,
          deps.category,
        ),
      ),
    ])
  },
  head: pageHead("settings:usage.title"),
  pendingComponent: OrganizationStatsPending,
  component: OrganizationStatsRoute,
})

function OrganizationStatsPending() {
  return (
    <>
      <div className="flex h-header flex-none items-center justify-between border-b bg-surface px-4">
        <Skeleton className="h-5 w-36" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32" />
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

function OrganizationStatsRoute() {
  const { t } = useTranslation("settings")
  const { organizationId } = useActiveOrganization()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const range = search.range ?? "24h"
  const transform = search.transform ?? "periodic"
  const clientDiscard = search.clientDiscard ?? false
  const category = search.category ?? "error"
  const update = (patch: StatsSearch) =>
    void navigate({ search: (prev) => parseStatsSearch({ ...prev, ...patch }), resetScroll: false })

  return (
    <>
      <PageHeader
        title={t("usage.title")}
        actions={
          <>
            <RadioDropdown
              value={category}
              align="start"
              prefix={t("usage.category.label")}
              options={[
                { value: "error", label: categoryLabel(t, "error") },
                { value: "transaction", label: categoryLabel(t, "transaction") },
              ]}
              onChange={(next) => {
                update({ category: next })
              }}
            />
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
          category={category}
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
  category,
  onClientDiscardChange,
}: {
  readonly organizationId: OrganizationId
  readonly range: UsageRange
  readonly transform: UsageTransform
  readonly clientDiscard: boolean
  readonly category: UsageCategory
  readonly onClientDiscardChange: (checked: boolean) => void
}) {
  const { t, i18n } = useTranslation("settings")
  const clientDiscardId = useId()
  const { projects } = useProjects()
  const chart = useSuspenseQuery(
    usageQueries.organization(range, ["outcome", "reason"], organizationId, category),
  )
  const table = useSuspenseQuery(
    usageQueries.organization(range, ["project", "outcome"], organizationId, category),
  )
  const totals = collectTotals(chart.data.groups)
  const rows = collectProjectRows(table.data.groups)
  const format = numberFormat(i18n.language)

  return (
    <SettingsPage>
      <UsageSummaryCards totals={totals} category={category} format={format} />
      <SettingsCard
        title={t("usage.chart.heading")}
        description={t("usage.chart.description")}
        action={
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Label htmlFor={clientDiscardId} className="text-xs font-normal">
              {t("usage.outcome.clientDiscard")}
            </Label>
            <Switch
              id={clientDiscardId}
              checked={clientDiscard}
              onCheckedChange={onClientDiscardChange}
            />
          </div>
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
          <ProjectsUsageTable rows={rows} projects={projects} category={category} format={format} />
        )}
      </SettingsCard>
    </SettingsPage>
  )
}
