import { scaleOrdinal } from "@tanstack/charts/scales/ordinal"
import { tooltip } from "@tanstack/charts/tooltip"
import { portal } from "@tanstack/charts/tooltip/portal"
import type { TFunction } from "i18next"

import { CHART_THEME } from "@/components/chart/chart.tsx"

import { outcomeLabel, type UsageOutcomeKey } from "./series.ts"

export const USAGE_SERIES_COLOR: Readonly<Record<UsageOutcomeKey, string>> = {
  accepted: "var(--watchpost-usage-accepted)",
  filtered: "var(--watchpost-usage-filtered)",
  rateLimited: "var(--watchpost-usage-limited)",
  invalid: "var(--watchpost-usage-invalid)",
  clientDiscard: "var(--watchpost-usage-discarded)",
}

export const USAGE_CHART_BASE = {
  margin: { top: 8, right: 8 },
  theme: CHART_THEME,
  focus: "group-x",
  maxFocusDistance: Number.POSITIVE_INFINITY,
} as const

export const USAGE_TOOLTIP_BASE = {
  use: tooltip,
  portal,
  anchor: "group-center",
  placement: ["top", "right", "left", "bottom"],
  sort: "color-domain",
} as const

export const usageColorScale = <Key extends string>(
  domain: readonly Key[],
  colors: Readonly<Record<Key, string>>,
) => ({
  scale: () =>
    scaleOrdinal<Key, string>()
      .domain(domain)
      .range(domain.map((key) => colors[key])),
})

export function buildUsageTooltipContent<
  Key extends UsageOutcomeKey,
  Datum extends { readonly value: number },
>(options: {
  readonly points: readonly { readonly xValue?: unknown; readonly datum: Datum }[]
  readonly keyOf: (datum: Datum) => Key
  readonly colors: Readonly<Record<Key, string>>
  readonly formatX: (value: number) => string
  readonly countFmt: Intl.NumberFormat
  readonly t: TFunction<"settings">
}) {
  const xValue = options.points[0]?.xValue
  const nonZero = options.points.filter((point) => point.datum.value > 0)
  const rows =
    nonZero.length === 0
      ? [{ label: outcomeLabel(options.t, "total"), value: options.countFmt.format(0) }]
      : nonZero.map((point) => {
          const key = options.keyOf(point.datum)
          return {
            label: outcomeLabel(options.t, key),
            value: options.countFmt.format(point.datum.value),
            color: options.colors[key],
            active: false,
          }
        })
  return typeof xValue === "number" ? { title: options.formatX(xValue), rows } : { rows }
}
