import { barY, defineChart, stack } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleBand } from "@tanstack/charts/scales/band"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { scaleOrdinal } from "@tanstack/charts/scales/ordinal"
import { tooltip } from "@tanstack/charts/tooltip"
import { portal } from "@tanstack/charts/tooltip/portal"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat, numberFormat } from "#/shared/lib/intl.ts"
import { CHART_THEME, Chart } from "@/components/chart/chart.tsx"

import {
  accumulateAll,
  collectSeries,
  OUTCOME_KEYS,
  outcomeLabels,
  type UsageGroup,
  type UsageOutcomeKey,
} from "./series.ts"

export type UsageTransform = "periodic" | "cumulative"

const SERIES_COLOR: Record<UsageOutcomeKey, string> = {
  accepted: "var(--color-chart-1)",
  filtered: "var(--color-chart-2)",
  rateLimited: "var(--color-chart-3)",
  invalid: "var(--color-chart-4)",
  clientDiscard: "var(--color-chart-5)",
}

type UsageDatum = {
  readonly interval: number
  readonly outcome: UsageOutcomeKey
  readonly value: number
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
  const { t, i18n } = useTranslation("settings")
  const collected = useMemo(
    () => collectSeries(groups, intervals.length),
    [groups, intervals.length],
  )
  const hasData = useMemo(
    () => OUTCOME_KEYS.some((key) => collected[key].some((value) => value > 0)),
    [collected],
  )

  const definition = useMemo(() => {
    const series = transform === "cumulative" ? accumulateAll(collected) : collected
    const visible = OUTCOME_KEYS.filter((key) => key !== "clientDiscard" || showClientDiscard)
    const labelFmt = dateFormat(i18n.language, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
      ...(intervalSeconds < 86_400
        ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const }
        : {}),
    })
    const labelOf = (interval: number) => labelFmt.format(new Date(interval * 1000))
    const compactFmt = numberFormat(i18n.language, { notation: "compact" })
    const countFmt = numberFormat(i18n.language)
    const labels = outcomeLabels(t)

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

    return defineChart({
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
          layout: stack({ order: visible }),
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<number>().domain(intervals).paddingInner(0.2).paddingOuter(0.05),
          axis: {
            line: false,
            ticks: {
              size: 0,
              padding: 8,
              format: labelOf,
            },
            tickLabels: {
              fontSize: 12,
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
              ...(maxTotal > 0 && maxTotal < 5
                ? { values: Array.from({ length: maxTotal + 1 }, (_, value) => value) }
                : { count: 5 }),
              format: (value: number) => compactFmt.format(value),
            },
            tickLabels: {
              fontSize: 12,
              opacity: 1,
            },
          },
        },
      },
      color: {
        scale: () =>
          scaleOrdinal<UsageOutcomeKey, string>()
            .domain(visible)
            .range(visible.map((key) => SERIES_COLOR[key])),
      },
      margin: { top: 8, right: 8 },
      theme: CHART_THEME,
      focus: "group-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      tooltip: {
        use: tooltip,
        portal,
        anchor: "group-center",
        placement: ["top", "right", "left", "bottom"],
        sort: "color-domain",
        content: (points) => {
          const interval = points[0]?.xValue
          const heading = interval === undefined ? {} : { title: labelOf(interval) }
          const nonZero = points.filter((point) => point.datum.value > 0)
          if (nonZero.length === 0) {
            return {
              ...heading,
              rows: [{ label: labels.total, value: countFmt.format(0) }],
            }
          }
          return {
            ...heading,
            rows: nonZero.map((point) => ({
              label: labels[point.datum.outcome],
              value: countFmt.format(point.datum.value),
              color: SERIES_COLOR[point.datum.outcome],
              active: false,
            })),
          }
        },
      },
    })
  }, [collected, intervals, intervalSeconds, transform, showClientDiscard, i18n.language, t])

  if (!hasData) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        {t("usage.chartEmpty")}
      </div>
    )
  }

  return (
    <Chart
      definition={definition}
      height={256}
      initialWidth={720}
      ariaLabel={t("usage.chart.title")}
    />
  )
}
