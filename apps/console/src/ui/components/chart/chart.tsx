import type { ChartTheme, ChartValue } from "@tanstack/charts"
import {
  Chart as TanStackChart,
  type ChartProps as TanStackChartProps,
} from "@tanstack/charts/react"
import { cn } from "cn"
import type { CSSProperties } from "react"

export const CHART_THEME: Partial<ChartTheme> = {
  foreground: "var(--color-foreground)",
  muted: "var(--color-muted-foreground)",
  grid: "var(--color-border)",
  background: "transparent",
  palette: [
    "var(--color-chart-1)",
    "var(--color-chart-2)",
    "var(--color-chart-3)",
    "var(--color-chart-4)",
    "var(--color-chart-5)",
  ],
  focusRing: false,
}

const CHART_STYLE: CSSProperties = {
  "--ts-chart-1": "var(--color-chart-1)",
  "--ts-chart-2": "var(--color-chart-2)",
  "--ts-chart-3": "var(--color-chart-3)",
  "--ts-chart-4": "var(--color-chart-4)",
  "--ts-chart-5": "var(--color-chart-5)",
  "--ts-chart-tooltip-background": "var(--color-popover)",
  "--ts-chart-tooltip-color": "var(--color-popover-foreground)",
  "--ts-chart-tooltip-border": "1px solid var(--color-border)",
  "--ts-chart-tooltip-border-radius": "var(--radius-md)",
  "--ts-chart-tooltip-shadow": "var(--shadow-md)",
  "--ts-chart-tooltip-padding": "0.5rem 0.75rem",
  "--ts-chart-tooltip-font": "400 0.75rem/1.4 var(--font-sans)",
}

export function Chart<
  TDatum = unknown,
  TXValue extends ChartValue = ChartValue,
  TYValue extends ChartValue = ChartValue,
>({ className, style, ...props }: TanStackChartProps<TDatum, TXValue, TYValue>) {
  return (
    <TanStackChart
      {...props}
      className={cn("w-full text-xs text-muted-foreground", className)}
      style={style === undefined ? CHART_STYLE : { ...CHART_STYLE, ...style }}
    />
  )
}
