import { NON_FAILURE_STATUSES, dateToEpochSeconds } from "@watchpost/contract"

import { formatUtcChartTime, numberFormat, scaleDuration } from "#/shared/format.ts"

const NON_FAILURE_STATUS_SET = new Set<string>(NON_FAILURE_STATUSES)

export const isNonFailureStatus = (status: string): boolean => NON_FAILURE_STATUS_SET.has(status)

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

export const formatChartTime = (date: Date, locale: string, intervalSeconds: number): string =>
  formatUtcChartTime(dateToEpochSeconds(date), locale, intervalSeconds < 86_400)
