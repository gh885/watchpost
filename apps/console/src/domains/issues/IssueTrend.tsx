import { useTranslation } from "react-i18next"
import { Bar, BarChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { dateFormat, numberFormat } from "#/shared/lib/intl.ts"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart.tsx"

type TrendPoint = {
  readonly index: number
  readonly value: number
}

function TrendTooltip({
  active,
  payload,
  countLabel,
  dateForIndex,
}: {
  readonly active?: boolean
  readonly payload?: readonly { readonly payload?: TrendPoint }[]
  readonly countLabel: string
  readonly dateForIndex: (index: number) => string | undefined
}) {
  const point = payload?.[0]?.payload
  if (active !== true || point === undefined) return null
  const date = dateForIndex(point.index)
  return (
    <div data-slot="issue-trend-tooltip">
      <div>
        <span>{countLabel}</span>
        <strong>{point.value}</strong>
      </div>
      {date === undefined ? null : <span>{date}</span>}
    </div>
  )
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
  const peak = Math.max(0, ...trend)
  const points = trend.map((value, index) => ({ index, value }))
  const chartConfig = {
    value: { label: t("columns.eventCount"), color: "var(--color-chart-1)" },
  }
  const dateFormatter = dateFormat(i18n.language, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
    timeZoneName: "short",
  })
  const numberFormatter = numberFormat(i18n.language, { notation: "compact" })
  const dateForIndex = (index: number) => {
    if (start === undefined || interval === undefined) return undefined
    return dateFormatter.format(new Date((start + index * interval) * 1000))
  }

  return (
    <div data-slot="issue-trend">
      <div data-slot="issue-trend-plot" aria-label={t("feed.trendLabel", { count: events })}>
        <ChartContainer
          config={chartConfig}
          initialDimension={{ width: 159, height: 36 }}
          className="aspect-auto h-9 w-full"
        >
          <BarChart
            accessibilityLayer
            data={points}
            margin={{ top: 0, right: peak > 0 ? 30 : 0, bottom: 0, left: 0 }}
          >
            <XAxis dataKey="index" hide />
            <YAxis hide domain={[0, peak > 0 ? peak * 1.6 : 1]} />
            {peak > 0 ? (
              <ReferenceLine
                y={peak}
                stroke="var(--color-border)"
                strokeOpacity={0.6}
                strokeDasharray="4 3"
              />
            ) : null}
            <ChartTooltip
              content={
                <TrendTooltip countLabel={t("columns.eventCount")} dateForIndex={dateForIndex} />
              }
              cursor={{ fill: "var(--color-neutral-muted)" }}
            />
            <Bar dataKey="value" fill="var(--color-value)" radius={0} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
        {peak > 0 ? <span data-slot="issue-trend-peak">{numberFormatter.format(peak)}</span> : null}
      </div>
      <span>{status}</span>
    </div>
  )
}
