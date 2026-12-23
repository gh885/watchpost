import { barY, defineChart, stack } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleBand } from "@tanstack/charts/scales/band"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import type { UsageBucket } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { dateFormat, numberFormat } from "#/shared/format.ts"
import { Chart } from "@/components/chart/chart.tsx"

import {
  buildUsageTooltipContent,
  USAGE_CHART_BASE,
  USAGE_SERIES_COLOR,
  USAGE_TOOLTIP_BASE,
  usageColorScale,
} from "./chart-options.ts"
import type { UsageTransform } from "./search.ts"
import {
  accumulateAll,
  collectSeries,
  OUTCOME_KEYS,
  type UsageGroup,
  type UsageOutcomeKey,
} from "./series.ts"

type UsageDatum = {
  readonly interval: number
  readonly outcome: UsageOutcomeKey
  readonly value: number
}

const PROJECT_SERIES = [
  { key: "accepted", field: "accepted" },
  { key: "rateLimited", field: "rate_limited" },
  { key: "invalid", field: "invalid" },
  { key: "clientDiscard", field: "client_discard" },
] as const

function StackedUsageBarChart({
  rows,
  intervals,
  order,
  showTime,
  paddingInner,
  fontSize,
  yTicks,
  height,
  initialWidth,
  ariaLabel,
}: {
  readonly rows: readonly UsageDatum[]
  readonly intervals: readonly number[]
  readonly order: readonly UsageOutcomeKey[]
  readonly showTime: boolean
  readonly paddingInner: number
  readonly fontSize: number
  readonly yTicks: { readonly count: number } | { readonly values: readonly number[] }
  readonly height: number
  readonly initialWidth: number
  readonly ariaLabel: string
}) {
  const { t, i18n } = useTranslation("settings")
  const labelFmt = dateFormat(i18n.language, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(showTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}),
  })
  const labelOf = (interval: number) => labelFmt.format(new Date(interval * 1000))
  const compactFmt = numberFormat(i18n.language, { notation: "compact" })
  const countFmt = numberFormat(i18n.language)

  const definition = defineChart({
    marks: [
      crosshair({
        x: {
          band: {
            fill: "var(--color-neutral-muted)",
            fillOpacity: 1,
          },
        },
        y: false,
      }),
      barY(rows, {
        x: "interval",
        y: "value",
        z: "outcome",
        color: "outcome",
        layout: stack({ order }),
      }),
    ],
    scales: {
      x: {
        scale: () =>
          scaleBand<number>().domain(intervals).paddingInner(paddingInner).paddingOuter(0.05),
        axis: {
          line: false,
          ticks: {
            size: 0,
            padding: 8,
            format: labelOf,
          },
          tickLabels: {
            fontSize,
            opacity: 1,
            thin: { minGap: 24 },
          },
        },
      },
      y: {
        scale: scaleLinear,
        nice: true,
        grid: {
          stroke: "var(--color-border)",
          strokeOpacity: 0.5,
        },
        axis: {
          line: false,
          ticks: {
            size: 0,
            padding: 8,
            ...yTicks,
            format: (value: number) => compactFmt.format(value),
          },
          tickLabels: {
            fontSize,
            opacity: 1,
          },
        },
      },
    },
    color: usageColorScale(order, USAGE_SERIES_COLOR),
    ...USAGE_CHART_BASE,
    tooltip: {
      ...USAGE_TOOLTIP_BASE,
      content: (points) =>
        buildUsageTooltipContent({
          points,
          keyOf: (datum) => datum.outcome,
          colors: USAGE_SERIES_COLOR,
          formatX: labelOf,
          countFmt,
          t,
        }),
    },
  })

  return (
    <Chart
      definition={definition}
      height={height}
      initialWidth={initialWidth}
      ariaLabel={ariaLabel}
    />
  )
}

export function UsageChart({
  groups,
  intervals,
  intervalSeconds,
  transform,
  showClientDiscard,
}: {
  readonly groups: readonly UsageGroup[]
  readonly intervals: readonly number[]
  readonly intervalSeconds: number
  readonly transform: UsageTransform
  readonly showClientDiscard: boolean
}) {
  const { t } = useTranslation("settings")
  const collected = collectSeries(groups, intervals.length)
  const hasData = OUTCOME_KEYS.some((key) => collected[key].some((value) => value > 0))
  const series = transform === "cumulative" ? accumulateAll(collected) : collected
  const visible = OUTCOME_KEYS.filter((key) => key !== "clientDiscard" || showClientDiscard)

  const rows: UsageDatum[] = []
  let maxTotal = 0
  for (let index = 0; index < intervals.length; index += 1) {
    const interval = intervals[index]
    if (interval === undefined) continue
    let total = 0
    for (const outcome of visible) {
      const value = series[outcome][index] ?? 0
      total += value
      rows.push({ interval, outcome, value })
    }
    if (total > maxTotal) maxTotal = total
  }

  if (!hasData) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        {t("usage.chartEmpty")}
      </div>
    )
  }

  return (
    <StackedUsageBarChart
      rows={rows}
      intervals={intervals}
      order={visible}
      showTime={intervalSeconds < 86_400}
      paddingInner={0.2}
      fontSize={12}
      yTicks={
        maxTotal > 0 && maxTotal < 5
          ? { values: Array.from({ length: maxTotal + 1 }, (_, value) => value) }
          : { count: 5 }
      }
      height={256}
      initialWidth={720}
      ariaLabel={t("usage.title")}
    />
  )
}

export function ProjectUsageChart({
  buckets,
  ariaLabel,
}: {
  readonly buckets: readonly UsageBucket[]
  readonly ariaLabel: string
}) {
  const intervals = buckets.map((bucket) => bucket.start)
  const order = PROJECT_SERIES.map((series) => series.key)
  const rows: UsageDatum[] = buckets.flatMap((bucket) =>
    PROJECT_SERIES.map((series) => ({
      interval: bucket.start,
      outcome: series.key,
      value: bucket[series.field],
    })),
  )

  return (
    <StackedUsageBarChart
      rows={rows}
      intervals={intervals}
      order={order}
      showTime
      paddingInner={0.15}
      fontSize={11}
      yTicks={{ count: 4 }}
      height={224}
      initialWidth={640}
      ariaLabel={ariaLabel}
    />
  )
}
