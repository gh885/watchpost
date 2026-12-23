import type { PerformanceBucket, TransactionStats } from "@watchpost/contract"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { formatDurationColumn, formatRate, formatTpm } from "#/domains/traces/format.ts"

import { MetricChart, type MetricPoint, type MetricSeriesSpec } from "./MetricChart.tsx"

function WidgetCard({
  title,
  value,
  children,
}: {
  readonly title: string
  readonly value?: string
  readonly children: ReactNode
}) {
  return (
    <section className="flex min-w-0 flex-col gap-1 overflow-hidden rounded-md border bg-card px-4 pt-4 pb-2">
      <header className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm leading-none font-medium text-foreground">{title}</h2>
        {value === undefined ? null : (
          <span className="text-xs text-muted-foreground tabular-nums">{value}</span>
        )}
      </header>
      {children}
    </section>
  )
}

const toPoints = (
  stats: TransactionStats,
  valuesOf: (bucket: PerformanceBucket) => Readonly<Record<string, number>>,
): readonly MetricPoint[] =>
  stats.series.map((bucket) => ({
    timestamp: bucket.timestamp,
    values: valuesOf(bucket),
  }))

export function PerformanceWidgets({ stats }: { readonly stats: TransactionStats }) {
  const { t, i18n } = useTranslation("traces")
  const locale = i18n.language
  const intervalSeconds = stats.interval_seconds
  const throughputSeries: readonly MetricSeriesSpec[] = [
    {
      key: "tpm",
      label: t("widgets.throughput"),
      color: "var(--color-chart-1)",
      format: formatTpm,
    },
  ]
  const durationSeries: readonly MetricSeriesSpec[] = [
    {
      key: "p50",
      label: "p50",
      color: "var(--color-chart-1)",
      format: formatDurationColumn,
    },
    {
      key: "p75",
      label: "p75",
      color: "var(--color-chart-2)",
      format: formatDurationColumn,
    },
    {
      key: "p95",
      label: "p95",
      color: "var(--color-chart-3)",
      format: formatDurationColumn,
    },
    {
      key: "p99",
      label: "p99",
      color: "var(--color-chart-4)",
      format: formatDurationColumn,
    },
  ]
  const failureSeries: readonly MetricSeriesSpec[] = [
    {
      key: "failure_rate",
      label: t("widgets.failureRate"),
      color: "var(--color-chart-bad)",
      format: formatRate,
    },
  ]
  const empty = stats.series.length === 0
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <WidgetCard
        title={t("widgets.throughput")}
        value={`${formatTpm(stats.overview.tpm, locale)} / min`}
      >
        {empty ? (
          <WidgetEmpty />
        ) : (
          <MetricChart
            points={toPoints(stats, (bucket) => ({ tpm: bucket.tpm }))}
            series={throughputSeries}
            intervalSeconds={intervalSeconds}
            area
            yFormat={formatTpm}
            ariaLabel={t("widgets.throughput")}
          />
        )}
      </WidgetCard>
      <WidgetCard title={t("widgets.durationPercentiles")}>
        {empty ? (
          <WidgetEmpty />
        ) : (
          <MetricChart
            points={toPoints(stats, (bucket) => ({
              p50: bucket.p50,
              p75: bucket.p75,
              p95: bucket.p95,
              p99: bucket.p99,
            }))}
            series={durationSeries}
            intervalSeconds={intervalSeconds}
            yFormat={formatDurationColumn}
            ariaLabel={t("widgets.durationPercentiles")}
          />
        )}
      </WidgetCard>
      <WidgetCard
        title={t("widgets.failureRate")}
        value={formatRate(stats.overview.failure_rate, locale)}
      >
        {empty ? (
          <WidgetEmpty />
        ) : (
          <MetricChart
            points={toPoints(stats, (bucket) => ({ failure_rate: bucket.failure_rate }))}
            series={failureSeries}
            intervalSeconds={intervalSeconds}
            area
            yFormat={formatRate}
            ariaLabel={t("widgets.failureRate")}
          />
        )}
      </WidgetCard>
    </div>
  )
}

function WidgetEmpty() {
  const { t } = useTranslation("traces")
  return (
    <div className="flex h-33 items-center justify-center text-xs text-muted-foreground">
      {t("widgets.empty")}
    </div>
  )
}
