import { barY, defineChart, stack } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleBand } from "@tanstack/charts/scales/band"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import type { UsageGroup } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { formatUtcChartTime, numberFormat } from "#/shared/format.ts"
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
  outcomeLabel,
  type ProjectUsagePoint,
  type UsageOutcomeKey,
} from "./series.ts"

type UsageDatum = {
  readonly interval: number
  readonly outcome: UsageOutcomeKey
  readonly value: number
}

export function UsageLegend({
  order,
  totals,
}: {
  readonly order: readonly UsageOutcomeKey[]
  readonly totals?: Readonly<Record<UsageOutcomeKey, number>>
}) {
  const { t, i18n } = useTranslation("settings")
  const format = numberFormat(i18n.language)
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
      {order.map((key) => (
        <span key={key} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className="size-2 rounded-xs"
            style={{ backgroundColor: USAGE_SERIES_COLOR[key] }}
          />
          <span className="text-muted-foreground">{outcomeLabel(t, key)}</span>
          {totals !== undefined && (
            <span className="font-medium text-foreground tabular-nums">
              {format.format(totals[key])}
            </span>
          )}
        </span>
      ))}
    </div>
  )
}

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
  const labelOf = (interval: number) => formatUtcChartTime(interval, i18n.language, showTime)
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

  if (maxTotal === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        {t("usage.chartEmpty")}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <UsageLegend order={visible} />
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
    </div>
  )
}

export function ProjectUsageChart({
  points,
  ariaLabel,
}: {
  readonly points: readonly ProjectUsagePoint[]
  readonly ariaLabel: string
}) {
  const intervals = points.map((point) => point.interval)
  const rows: UsageDatum[] = points.flatMap(({ interval, values }) =>
    OUTCOME_KEYS.map((outcome) => ({ interval, outcome, value: values[outcome] })),
  )

  return (
    <StackedUsageBarChart
      rows={rows}
      intervals={intervals}
      order={OUTCOME_KEYS}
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
