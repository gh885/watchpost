import { useTranslation } from "react-i18next"
import { Bar, BarChart, ReferenceLine, XAxis, YAxis } from "recharts"

import { dateFormat, numberFormat } from "#/shared/lib/intl.ts"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart.tsx"

type TrendPoint = { readonly index: number; readonly value: number }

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
    <div
      data-slot="issue-trend-tooltip"
      className="flex flex-col gap-2 rounded-lg border bg-overlay px-3 py-2 text-xs whitespace-nowrap text-foreground shadow-popup"
    >
      <div className="flex justify-between gap-8">
        <span>{countLabel}</span>
        <strong>{point.value}</strong>
      </div>
      {date !== undefined && <span>{date}</span>}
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
  const dateFmt = dateFormat(i18n.language, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
    timeZoneName: "short",
  })
  const numFmt = numberFormat(i18n.language, { notation: "compact" })

  return (
    <div data-slot="issue-trend" className="flex flex-col text-xs text-muted-foreground">
      <div
        data-slot="issue-trend-plot"
        className="relative z-1 block h-9 w-full"
        aria-label={t("feed.trendLabel", { count: events })}
      >
        <ChartContainer
          config={{ value: { label: t("columns.eventCount"), color: "var(--color-chart-1)" } }}
          initialDimension={{ width: 159, height: 36 }}
          className="aspect-auto h-9 w-full"
        >
          <BarChart
            accessibilityLayer
            data={trend.map((value, index) => ({ index, value }))}
            margin={{ top: 0, right: peak > 0 ? 30 : 0, bottom: 0, left: 0 }}
          >
            <XAxis dataKey="index" hide />
            <YAxis hide domain={[0, peak > 0 ? peak * 1.6 : 1]} />
            {peak > 0 && (
              <ReferenceLine
                y={peak}
                stroke="var(--color-border)"
                strokeOpacity={0.6}
                strokeDasharray="4 3"
              />
            )}
            <ChartTooltip
              content={
                <TrendTooltip
                  countLabel={t("columns.eventCount")}
                  dateForIndex={(i) =>
                    start !== undefined && interval !== undefined
                      ? dateFmt.format(new Date((start + i * interval) * 1000))
                      : undefined
                  }
                />
              }
              cursor={{ fill: "var(--color-neutral-muted)" }}
            />
            <Bar dataKey="value" fill="var(--color-value)" radius={0} isAnimationActive={false} />
          </BarChart>
        </ChartContainer>
        {peak > 0 && (
          <span
            data-slot="issue-trend-peak"
            className="pointer-events-none absolute top-0 right-0 text-micro leading-none text-muted-foreground"
          >
            {numFmt.format(peak)}
          </span>
        )}
      </div>
      <span>{status}</span>
    </div>
  )
}
