import { barY, defineChart, ruleY } from "@tanstack/charts"
import { crosshair } from "@tanstack/charts/crosshair"
import { scaleBand } from "@tanstack/charts/scales/band"
import { scaleLinear } from "@tanstack/charts/scales/linear"
import { tooltip } from "@tanstack/charts/tooltip"
import { portal } from "@tanstack/charts/tooltip/portal"
import { epochSecondsToDate } from "@watchpost/contract"
import { useTranslation } from "react-i18next"

import { dateFormat, numberFormat } from "#/shared/format.ts"
import { CHART_THEME, Chart } from "@/components/chart/chart.tsx"

const COMPACT_NUMBER_OPTIONS: Intl.NumberFormatOptions = { notation: "compact" }

const UTC_TREND_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
  timeZoneName: "short",
}

const VIEW_WIDTH = 159
const VIEW_HEIGHT = 36
const PEAK_GUTTER = 30
const BAR_GAP_RATIO = 0.2

type TrendRow = {
  readonly index: number
  readonly value: number
  readonly date: string | undefined
}

export function IssueTrend({
  trend,
  events,
  start,
  interval,
  status,
}: {
  readonly trend: readonly number[]
  readonly events: number
  readonly start: number | undefined
  readonly interval: number | undefined
  readonly status: string
}) {
  const { t, i18n } = useTranslation("issues")
  const peak = trend.length === 0 ? 0 : Math.max(0, ...trend)
  const domainMax = peak > 0 ? peak * 1.6 : 1
  const yDomain = [0, domainMax] as const
  const dateFormatter = dateFormat(i18n.language, UTC_TREND_DATE_OPTIONS)
  const rows: TrendRow[] = trend.map((value, index) => ({
    index,
    value,
    date:
      start !== undefined && interval !== undefined
        ? dateFormatter.format(epochSecondsToDate(start + index * interval))
        : undefined,
  }))
  const buckets = rows.map((row) => row.index)
  const peakRow: TrendRow = { index: 0, value: peak, date: undefined }

  const definition = defineChart({
    marks: [
      crosshair({
        x: { band: { fill: "var(--color-neutral-muted)" } },
        y: false,
      }),
      barY(rows, {
        x: "index",
        y: "value",
        fill: "var(--color-chart-1)",
      }),
      ...(peak > 0
        ? [
            ruleY([peakRow], {
              y: "value",
              stroke: "var(--color-border)",
              strokeOpacity: 0.6,
              strokeDasharray: "4 3",
            }),
          ]
        : []),
    ],
    scales: {
      x: {
        scale: scaleBand<number>().domain(buckets).paddingInner(BAR_GAP_RATIO),
      },
      y: {
        scale: scaleLinear().domain(yDomain),
      },
    },
    guides: false,
    margin: { top: 0, right: peak > 0 ? PEAK_GUTTER : 0, bottom: 0, left: 0 },
    theme: CHART_THEME,
    focus: "group-x",
    maxFocusDistance: Number.POSITIVE_INFINITY,
    focusRing: false,
    keyboard: false,
    tooltip: {
      use: tooltip,
      portal,
      anchor: "group-center",
      placement: ["top", "right", "left", "bottom"],
      content: (points) => {
        const datum = points[0]?.datum
        if (datum === undefined) return { rows: [] }
        return {
          ...(datum.date === undefined ? {} : { title: datum.date }),
          rows: [{ label: t("columns.eventCount"), value: String(datum.value) }],
        }
      },
    },
  })

  return (
    <div data-slot="issue-trend" className="flex flex-col text-xs text-muted-foreground">
      <div data-slot="issue-trend-plot" className="relative z-1 block h-9 w-full">
        <Chart
          definition={definition}
          height={VIEW_HEIGHT}
          initialWidth={VIEW_WIDTH}
          tabIndex={-1}
          ariaLabel={t("feed.trendLabel", { count: events })}
        />
        {peak > 0 && (
          <span
            data-slot="issue-trend-peak"
            className="pointer-events-none absolute top-0 right-0 text-micro leading-none text-muted-foreground"
          >
            {numberFormat(i18n.language, COMPACT_NUMBER_OPTIONS).format(peak)}
          </span>
        )}
      </div>
      <span>{status}</span>
    </div>
  )
}
