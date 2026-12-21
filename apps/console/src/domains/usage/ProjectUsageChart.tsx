import { barY, defineChart, stack } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleBand } from "@tanstack/charts/scales/band"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import type { UsageBucket } from "@watchpost/contract"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat, numberFormat } from "#/shared/lib/format.ts"
import { Chart } from "@/components/chart/chart.tsx"

import { USAGE_CHART_BASE, USAGE_TOOLTIP_BASE, usageColorScale } from "./chartOptions.ts"

const SERIES = [
  { key: "accepted", field: "accepted", color: "var(--color-chart-1)" },
  { key: "rateLimited", field: "rate_limited", color: "var(--color-chart-3)" },
  { key: "invalid", field: "invalid", color: "var(--color-chart-4)" },
  { key: "clientDiscard", field: "client_discard", color: "var(--color-chart-5)" },
] as const

type SeriesKey = (typeof SERIES)[number]["key"]

type Datum = {
  readonly start: number
  readonly key: SeriesKey
  readonly value: number
}

const SERIES_COLOR: Record<SeriesKey, string> = {
  accepted: "var(--color-chart-1)",
  rateLimited: "var(--color-chart-3)",
  invalid: "var(--color-chart-4)",
  clientDiscard: "var(--color-chart-5)",
}

export function ProjectUsageChart({
  buckets,
  ariaLabel,
}: {
  readonly buckets: readonly UsageBucket[]
  readonly ariaLabel: string
}) {
  const { t, i18n } = useTranslation("settings")
  const definition = useMemo(() => {
    const labels: Record<SeriesKey, string> = {
      accepted: t("usage.outcome.accepted"),
      rateLimited: t("usage.outcome.rateLimited"),
      invalid: t("usage.outcome.invalid"),
      clientDiscard: t("usage.outcome.clientDiscard"),
    }
    const starts = buckets.map((bucket) => bucket.start)
    const rows: Datum[] = buckets.flatMap((bucket) =>
      SERIES.map((series) => ({
        start: bucket.start,
        key: series.key,
        value: bucket[series.field],
      })),
    )
    const labelFmt = dateFormat(i18n.language, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "UTC",
    })
    const labelOf = (start: number) => labelFmt.format(new Date(start * 1000))
    const compactFmt = numberFormat(i18n.language, { notation: "compact" })
    const countFmt = numberFormat(i18n.language)
    const order = SERIES.map((series) => series.key)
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
          x: "start",
          y: "value",
          z: "key",
          color: "key",
          layout: stack({ order }),
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<number>().domain(starts).paddingInner(0.15).paddingOuter(0.05),
          axis: {
            line: false,
            ticks: {
              size: 0,
              padding: 8,
              format: labelOf,
            },
            tickLabels: {
              fontSize: 11,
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
              count: 4,
              format: (value: number) => compactFmt.format(value),
            },
            tickLabels: {
              fontSize: 11,
              opacity: 1,
            },
          },
        },
      },
      color: usageColorScale(order, SERIES_COLOR),
      ...USAGE_CHART_BASE,
      tooltip: {
        ...USAGE_TOOLTIP_BASE,
        content: (points) => {
          const start = points[0]?.xValue
          const nonZero = points.filter((point) => point.datum.value > 0)
          const tooltipRows =
            nonZero.length === 0
              ? [{ label: t("usage.outcome.total"), value: countFmt.format(0) }]
              : nonZero.map((point) => ({
                  label: labels[point.datum.key],
                  value: countFmt.format(point.datum.value),
                  color: SERIES_COLOR[point.datum.key],
                  active: false,
                }))
          return typeof start === "number"
            ? { title: labelOf(start), rows: tooltipRows }
            : { rows: tooltipRows }
        },
      },
    })
  }, [buckets, i18n.language, t])
  return <Chart definition={definition} height={224} initialWidth={640} ariaLabel={ariaLabel} />
}
