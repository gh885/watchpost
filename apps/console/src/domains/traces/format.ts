import { NON_FAILURE_STATUSES } from "@watchpost/contract"

import { dateFormat, formatUtcDateTime, numberFormat } from "#/shared/lib/format.ts"

export { formatUtcDateTime }

const NON_FAILURE_STATUS_SET = new Set<string>(NON_FAILURE_STATUSES)

export const isNonFailureStatus = (status: string): boolean => NON_FAILURE_STATUS_SET.has(status)

const DURATION_UNITS = [
  { divisor: 86_400_000, unit: "d" },
  { divisor: 3_600_000, unit: "h" },
  { divisor: 60_000, unit: "m" },
  { divisor: 1000, unit: "s" },
] as const

const chartTimeFormats = new Map<string, Intl.DateTimeFormat>()

const scaleDuration = (durationMs: number): { readonly value: number; readonly unit: string } => {
  for (const entry of DURATION_UNITS) {
    if (durationMs >= entry.divisor) {
      return { value: durationMs / entry.divisor, unit: entry.unit }
    }
  }
  return { value: durationMs, unit: "ms" }
}

export const formatTraceDuration = (
  durationMs: number,
  options?: {
    readonly locale?: string
    readonly padZero?: boolean
  },
): string => {
  const safeMs = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0
  const { value, unit } = scaleDuration(safeMs)
  if (options?.locale !== undefined) {
    return `${numberFormat(options.locale, { maximumFractionDigits: 2 }).format(value)} ${unit}`
  }
  if (safeMs === 0) return options?.padZero === true ? "0.00ms" : "0ms"
  return `${value.toFixed(2)}${unit}`
}

export const formatDurationColumn = (durationMs: number, locale: string): string =>
  formatTraceDuration(durationMs, { locale })

export const formatTpm = (value: number, locale: string): string => {
  if (!Number.isFinite(value) || value <= 0) return "0"
  if (value >= 100) return numberFormat(locale, { maximumFractionDigits: 0 }).format(value)
  if (value >= 1) return numberFormat(locale, { maximumFractionDigits: 2 }).format(value)
  return numberFormat(locale, { maximumFractionDigits: 4 }).format(value)
}

export const formatRate = (ratio: number, locale: string): string =>
  numberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
    Number.isFinite(ratio) ? ratio : 0,
  )

export const formatApdex = (value: number, locale: string): string =>
  numberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number.isFinite(value) ? value : 0,
  )

export const formatMisery = (value: number, locale: string): string =>
  numberFormat(locale, { maximumFractionDigits: 3 }).format(Number.isFinite(value) ? value : 0)

export const formatTraceCount = (value: number, locale: string): string =>
  numberFormat(locale).format(Number.isFinite(value) ? value : 0)

export const formatChartTime = (date: Date, locale: string, intervalSeconds: number): string => {
  const key = `${locale}:${intervalSeconds >= 86_400 ? "day" : "hour"}`
  let formatter = chartTimeFormats.get(key)
  if (formatter === undefined) {
    formatter = dateFormat(locale, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
      ...(intervalSeconds < 86_400
        ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const }
        : {}),
    })
    chartTimeFormats.set(key, formatter)
  }
  return formatter.format(date)
}
