import { useQuery } from "@tanstack/react-query"
import type { ProjectId } from "@watchpost/contract"
import { Option } from "effect"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { numberFormat } from "#/shared/format.ts"
import { QueryFallback } from "#/shared/query/QueryFeedback.tsx"
import { SettingsCard } from "@/components/settings-card.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs.tsx"

import { usageQueries, type UsageCategory } from "./queries.ts"
import { categoryLabel, collectBucketTotals, outcomeLabel } from "./series.ts"
import { ProjectUsageChart } from "./UsageChart.tsx"

export function ProjectUsageCard({ projectId }: { readonly projectId: ProjectId }) {
  const { t, i18n } = useTranslation("settings")
  const [category, setCategory] = useState<UsageCategory>("error")
  const query = useQuery({
    ...usageQueries.project(projectId, category),
    select: ({ buckets, quota, transactionQuota }) => {
      const totals = collectBucketTotals(buckets)
      return {
        buckets,
        totals,
        hasData: Object.values(totals).some((value) => value > 0),
        quota: Option.getOrUndefined(category === "transaction" ? transactionQuota : quota),
      }
    },
  })
  const usage = query.data
  const format = numberFormat(i18n.language)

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
        {usage === undefined ? (
          <QueryFallback query={query} pendingFallback={<Skeleton className="h-56 w-full" />} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span className="text-muted-foreground">
                {t("quotas.usage.quota")}:
                <strong className="ml-1.5 font-medium text-foreground">
                  {usage.quota === undefined
                    ? t("quotas.usage.unlimited")
                    : format.format(usage.quota)}
                </strong>
              </span>
              {(["accepted", "rateLimited", "invalid", "clientDiscard"] as const).map((key) => (
                <span key={key} className="flex items-baseline gap-1.5">
                  <span className="text-muted-foreground">{outcomeLabel(t, key)}</span>
                  <span className="font-medium text-foreground tabular-nums">
                    {format.format(usage.totals[key])}
                  </span>
                </span>
              ))}
            </div>
            {usage.hasData ? (
              <ProjectUsageChart
                buckets={usage.buckets}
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
