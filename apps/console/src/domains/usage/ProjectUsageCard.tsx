import { useQuery } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { numberFormat } from "#/shared/format.ts"
import { QueryError } from "#/shared/query/QueryFeedback.tsx"
import { SettingsCard } from "#/shared/ui/SettingsCard.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"

import { ProjectUsageChart } from "./ProjectUsageChart.tsx"
import { usageQueries, type UsageCategory } from "./queries.ts"
import { categoryLabel, collectBucketTotals, outcomeLabel } from "./series.ts"

export function ProjectUsageCard({ projectId }: { readonly projectId: ProjectId }) {
  const { t, i18n } = useTranslation("settings")
  const [category, setCategory] = useState<UsageCategory>("error")
  const query = useQuery(usageQueries.project(projectId, category))
  const format = numberFormat(i18n.language)
  const totals = collectBucketTotals(query.data?.buckets ?? [])
  const hasData = Object.values(totals).some((value) => value > 0)
  const quota =
    query.data === undefined
      ? undefined
      : Option.getOrNull(
          category === "transaction" ? query.data.transactionQuota : query.data.quota,
        )

  return (
    <SettingsCard
      title={t("quotas.usage.title")}
      description={t("quotas.usage.description")}
      action={
        <Tabs
          value={category}
          onValueChange={(next: unknown) => {
            if (next === "error" || next === "transaction") setCategory(next)
          }}
        >
          <TabsList>
            <TabsTrigger value="error">{categoryLabel(t, "error")}</TabsTrigger>
            <TabsTrigger value="transaction">{categoryLabel(t, "transaction")}</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        {query.isPending ? (
          <Skeleton className="h-56 w-full" />
        ) : query.isLoadingError ? (
          <QueryError
            onRetry={() => {
              void query.refetch()
            }}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span className="text-muted-foreground">
                {t("quotas.usage.quota")}:
                <strong className="ml-1.5 font-medium text-foreground">
                  {quota === null || quota === undefined
                    ? t("quotas.usage.unlimited")
                    : format.format(quota)}
                </strong>
              </span>
              {(["accepted", "rateLimited", "invalid", "clientDiscard"] as const).map((key) => (
                <span key={key} className="flex items-baseline gap-1.5">
                  <span className="text-muted-foreground">{outcomeLabel(t, key)}</span>
                  <span className="font-medium text-foreground tabular-nums">
                    {format.format(totals[key])}
                  </span>
                </span>
              ))}
            </div>
            {hasData ? (
              <ProjectUsageChart
                buckets={query.data.buckets}
                ariaLabel={t("quotas.usage.chartAria", { category: categoryLabel(t, category) })}
              />
            ) : (
              <p className="flex h-56 items-center justify-center text-sm text-muted-foreground">
                {t("quotas.usage.empty")}
              </p>
            )}
          </>
        )}
      </div>
    </SettingsCard>
  )
}
