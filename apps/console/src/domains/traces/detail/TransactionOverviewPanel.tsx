import { keepPreviousData, useQuery } from "@tanstack/react-query"
import type { ProjectId, TransactionStats } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import {
  formatApdex,
  formatMisery,
  formatRate,
  formatTpm,
  formatTraceCount,
} from "#/domains/traces/format.ts"
import { PerformanceWidgets } from "#/domains/traces/performance/PerformanceWidgets.tsx"
import { WebVitalsCards } from "#/domains/traces/performance/WebVitalsCards.tsx"
import { traceQueries, type TraceWindowQuery } from "#/domains/traces/queries.ts"
import { QueryError } from "#/shared/query/QueryFeedback.tsx"
import { Skeleton } from "@/components/ui/skeleton.tsx"

function ScoreCard({ title, score }: { readonly title: string; readonly score: string }) {
  return (
    <section className="flex min-h-24 flex-col justify-between gap-2 rounded-md border bg-card px-4 py-4">
      <div className="truncate text-sm leading-none font-medium text-foreground" title={title}>
        {title}
      </div>
      <div className="truncate text-3xl leading-none tabular-nums text-foreground" title={score}>
        {score}
      </div>
    </section>
  )
}

function ScoreCards({ stats }: { readonly stats: TransactionStats }) {
  const { t, i18n } = useTranslation("traces")
  const locale = i18n.language
  const cards = [
    {
      key: "total",
      title: t("summary.cards.total"),
      score: formatTraceCount(stats.overview.count, locale),
    },
    {
      key: "tpm",
      title: t("summary.cards.tpm"),
      score: formatTpm(stats.overview.tpm, locale),
    },
    {
      key: "failureRate",
      title: t("summary.cards.failureRate"),
      score: formatRate(stats.overview.failure_rate, locale),
    },
    {
      key: "apdex",
      title: t("summary.cards.apdex"),
      score: formatApdex(stats.overview.apdex, locale),
    },
    {
      key: "users",
      title: t("summary.cards.users"),
      score: formatTraceCount(stats.overview.user_count, locale),
    },
    {
      key: "userMisery",
      title: t("summary.cards.userMisery"),
      score: formatMisery(stats.overview.user_misery, locale),
    },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cards.map((card) => (
        <ScoreCard key={card.key} title={card.title} score={card.score} />
      ))}
    </div>
  )
}

function OverviewSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((key) => (
          <Skeleton key={key} className="h-24 w-full" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <Skeleton key={key} className="h-44 w-full" />
        ))}
      </div>
    </>
  )
}

export function TransactionOverviewPanel({
  projectId,
  transaction,
  filters,
}: {
  readonly projectId: ProjectId
  readonly transaction: string
  readonly filters: TraceWindowQuery
}) {
  const { t } = useTranslation("traces")
  const query = useQuery({
    ...traceQueries.transactionStats(projectId, { ...filters, transaction }),
    placeholderData: keepPreviousData,
  })
  if (query.data === undefined) {
    return query.isError ? (
      <QueryError
        onRetry={() => {
          void query.refetch()
        }}
      />
    ) : (
      <OverviewSkeleton />
    )
  }
  return (
    <>
      <ScoreCards stats={query.data} />
      <PerformanceWidgets stats={query.data} />
      <WebVitalsCards vitals={query.data.vitals} />
      {query.isError && (
        <p className="text-xs text-destructive" role="alert">
          {t("summary.staleData")}
        </p>
      )}
    </>
  )
}
