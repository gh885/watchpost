import { scaleOrdinal } from "@tanstack/charts/scales/ordinal"
import { tooltip } from "@tanstack/charts/tooltip"
import { portal } from "@tanstack/charts/tooltip/portal"

import { CHART_THEME } from "@/components/chart/chart.tsx"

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
