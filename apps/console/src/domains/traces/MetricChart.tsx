import { areaY, defineChart, lineY } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { scaleOrdinal } from "@tanstack/charts/scales/ordinal"
import { scaleUtc } from "@tanstack/charts/scales/time"
import { tooltip } from "@tanstack/charts/tooltip"
import { portal } from "@tanstack/charts/tooltip/portal"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { CHART_THEME, Chart } from "@/components/chart/chart.tsx"

import { formatChartTime } from "./format.ts"

export type MetricSeriesSpec = {
  readonly key: string
  readonly label: string
  readonly color: string
  readonly format: (value: number, locale: string) => string
}

export type MetricPoint = {
  readonly timestamp: number
  readonly values: Readonly<Record<string, number>>
}

type ChartRow = {
  readonly date: Date
  readonly timestamp: number
  readonly series: string
  readonly value: number
}

const ZERO_DOMAIN = [0, 1] as const

export function MetricChart({
  points,
  series,
  intervalSeconds,
  height = 132,
  area = false,
  yFormat,
  ariaLabel,
}: {
  readonly points: readonly MetricPoint[]
  readonly series: readonly MetricSeriesSpec[]
  readonly intervalSeconds: number
  readonly height?: number
  readonly area?: boolean
  readonly yFormat?: (value: number, locale: string) => string
  readonly ariaLabel: string
}) {
  const { i18n } = useTranslation("traces")
  const locale = i18n.language

  const definition = useMemo(() => {
    const rows: ChartRow[] = points.flatMap((point) =>
      series.map((spec) => ({
        date: new Date(point.timestamp * 1000),
        timestamp: point.timestamp,
        series: spec.key,
        value: point.values[spec.key] ?? 0,
      })),
    )
    const formatValue = yFormat ?? ((value: number, _lang: string) => String(value))
    const hasValues = rows.some((row) => row.value !== 0)
    const specByKey = new Map(series.map((spec) => [spec.key, spec] as const))
    const colorScale = () =>
      scaleOrdinal<string, string>()
        .domain(series.map((spec) => spec.key))
        .range(series.map((spec) => spec.color))
    return defineChart({
      marks: [
        crosshair({
          x: {
            stroke: "var(--color-border-strong)",
            strokeOpacity: 0.6,
          },
          y: false,
        }),
        ...(area
          ? [
              areaY(rows, {
                x: "date",
                y: "value",
                z: "series",
                color: "series",
                fillOpacity: 0.16,
              }),
            ]
          : []),
        lineY(rows, {
          x: "date",
          y: "value",
          z: "series",
          color: "series",
          strokeWidth: 1.5,
        }),
      ],
      scales: {
        x: {
          scale: scaleUtc,
          axis: {
            line: false,
            ticks: {
              count: 4,
              size: 0,
              padding: 8,
              format: (value: Date) => formatChartTime(value, locale, intervalSeconds),
            },
            tickLabels: {
              fontSize: 11,
              opacity: 1,
              thin: { minGap: 20 },
            },
          },
        },
        y: {
          scale: hasValues ? scaleLinear : () => scaleLinear().domain(ZERO_DOMAIN),
          nice: true,
          grid: {
            stroke: "var(--color-border)",
            strokeOpacity: 0.5,
          },
          axis: {
            line: false,
            ticks: {
              count: 4,
              size: 0,
              padding: 8,
              format: (value: number) => formatValue(value, locale),
            },
            tickLabels: {
              fontSize: 11,
              opacity: 1,
            },
          },
        },
      },
      color: { scale: colorScale },
      margin: { top: 8 },
      theme: CHART_THEME,
      focus: "group-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      tooltip: {
        use: tooltip,
        portal,
        anchor: "group-center",
        placement: ["top", "right", "left", "bottom"],
        sort: "color-domain",
        content: (items) => {
          const first = items[0]
          const timestamp = first?.datum.timestamp
          const tooltipRows = series.flatMap((spec) => {
            const point = items.find((item) => item.datum.series === spec.key)
            if (point === undefined) return []
            const matched = specByKey.get(spec.key) ?? spec
            return [
              {
                label: matched.label,
                value: matched.format(point.datum.value, locale),
                color: matched.color,
                active: false,
              },
            ]
          })
          return timestamp === undefined
            ? { rows: tooltipRows }
            : {
                title: formatChartTime(new Date(timestamp * 1000), locale, intervalSeconds),
                rows: tooltipRows,
              }
        },
      },
    })
  }, [area, intervalSeconds, locale, points, series, yFormat])

  return <Chart definition={definition} height={height} initialWidth={360} ariaLabel={ariaLabel} />
}
