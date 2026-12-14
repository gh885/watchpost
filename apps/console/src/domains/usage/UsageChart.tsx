import { useTranslation } from "react-i18next"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"

import { dateFormat, numberFormat } from "#/shared/lib/intl.ts"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart.tsx"

import {
  accumulateAll,
  collectSeries,
  type UsageGroup,
  type UsageOutcomeKey,
  type UsageOutcomeSeries,
} from "./series.ts"

export type UsageTransform = "periodic" | "cumulative"

const SERIES_ORDER: readonly UsageOutcomeKey[] = [
  "accepted",
  "filtered",
  "rateLimited",
  "invalid",
  "clientDiscard",
]

const SERIES_COLOR: Record<UsageOutcomeKey, string> = {
  accepted: "var(--color-chart-1)",
  filtered: "var(--color-chart-2)",
  rateLimited: "var(--color-chart-3)",
  invalid: "var(--color-chart-4)",
  clientDiscard: "var(--color-chart-5)",
}

const hasUsage = (series: UsageOutcomeSeries) =>
  SERIES_ORDER.some((key) => series[key].some((value) => value > 0))

type UsagePoint = {
  readonly interval: number
  readonly label: string
  readonly accepted: number
  readonly filtered: number
  readonly rateLimited: number
  readonly invalid: number
  readonly clientDiscard: number
}

function UsageTooltip({
  active,
  payload,
  series,
  labelOf,
  countLabel,
}: {
  readonly active?: boolean
  readonly payload?: readonly { readonly payload?: UsagePoint | undefined }[]
  readonly series: readonly UsageOutcomeKey[]
  readonly labelOf: (interval: number) => string
  readonly countLabel: (key: UsageOutcomeKey) => string
}) {
  const point = payload?.[0]?.payload
  if (active !== true || point === undefined) return null
  const interval = point.interval
  const rows = series.map((key) => ({ key, value: point[key] })).filter((row) => row.value > 0)
  return (
    <div
      data-slot="usage-tooltip"
      className="min-w-40 rounded-md border bg-popover px-3 py-2 text-xs shadow-md"
    >
      <div className="mb-1 font-medium">{labelOf(interval)}</div>
      {rows.length === 0 ? (
        <div className="text-muted-foreground">0</div>
      ) : (
        rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-2 rounded-xs"
                style={{ backgroundColor: SERIES_COLOR[row.key] }}
              />
              <span className="text-muted-foreground">{countLabel(row.key)}</span>
            </span>
            <span className="tabular-nums">{row.value.toLocaleString()}</span>
          </div>
        ))
      )}
    </div>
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
  const { t, i18n } = useTranslation("settings")
  const collected = collectSeries(groups, intervals.length)
  const series = transform === "cumulative" ? accumulateAll(collected) : collected
  const visible = SERIES_ORDER.filter((key) => key !== "clientDiscard" || showClientDiscard)
  const labelFormatter = dateFormat(i18n.language, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(intervalSeconds < 86_400
      ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const }
      : {}),
  })
  const labelOf = (interval: number) => labelFormatter.format(new Date(interval * 1000))
  const numberFormatter = numberFormat(i18n.language, { notation: "compact" })
  const points: readonly UsagePoint[] = intervals.map((interval, index) => ({
    interval,
    label: labelOf(interval),
    accepted: series.accepted[index] ?? 0,
    filtered: series.filtered[index] ?? 0,
    rateLimited: series.rateLimited[index] ?? 0,
    invalid: series.invalid[index] ?? 0,
    clientDiscard: series.clientDiscard[index] ?? 0,
  }))
  const countLabel = (key: UsageOutcomeKey) => {
    const labels = {
      accepted: t("usage.outcome.accepted"),
      filtered: t("usage.outcome.filtered"),
      rateLimited: t("usage.outcome.rateLimited"),
      invalid: t("usage.outcome.invalid"),
      clientDiscard: t("usage.outcome.clientDiscard"),
    } satisfies Record<UsageOutcomeKey, string>
    return labels[key]
  }
  const chartConfig = Object.fromEntries(
    visible.map((key) => [key, { label: countLabel(key), color: SERIES_COLOR[key] }]),
  )

  if (!hasUsage(collected)) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
        {t("usage.chartEmpty")}
      </div>
    )
  }

  return (
    <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
      <BarChart accessibilityLayer data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeOpacity={0.5} />
        <XAxis
          dataKey="label"
          tickLine={false}
          axisLine={false}
          minTickGap={24}
          tickMargin={8}
          className="text-xs"
        />
        <YAxis
          width={48}
          allowDecimals={false}
          tickLine={false}
          axisLine={false}
          className="text-xs"
          tickFormatter={(value: number) => numberFormatter.format(value)}
        />
        <ChartTooltip
          cursor={{ fill: "var(--color-neutral-muted)" }}
          content={<UsageTooltip series={visible} labelOf={labelOf} countLabel={countLabel} />}
        />
        {visible.map((key) => (
          <Bar
            key={key}
            dataKey={key}
            stackId="usage"
            fill={SERIES_COLOR[key]}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ChartContainer>
  )
}
