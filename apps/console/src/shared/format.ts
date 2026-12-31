import {
  dateToEpochSeconds,
  epochSecondsNow,
  epochSecondsToDate,
  parseRelativeRange,
} from "@watchpost/contract"

const dateFormats = new Map<string, Intl.DateTimeFormat>()
const numberFormats = new Map<string, Intl.NumberFormat>()

function cached<O, V>(
  cache: Map<string, V>,
  Ctor: new (locale: string, options: O) => V,
  locale: string,
  options: O,
): V {
  const key = JSON.stringify([locale, options])
  const existing = cache.get(key)
  if (existing !== undefined) return existing
  const created = new Ctor(locale, options)
  cache.set(key, created)
  return created
}

export function dateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return cached(dateFormats, Intl.DateTimeFormat, locale, options)
}

export function numberFormat(
  locale: string,
  options: Intl.NumberFormatOptions = {},
): Intl.NumberFormat {
  return cached(numberFormats, Intl.NumberFormat, locale, options)
}

const MEDIUM_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
}

const UTC_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
}

const UTC_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZone: "UTC",
  timeZoneName: "short",
}

const SHORT_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
}

const UTC_CHART_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
}

const UTC_CHART_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  ...UTC_CHART_DATE_OPTIONS,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
}

export function formatTime(seconds: number, locale: string): string {
  return dateFormat(locale, MEDIUM_DATE_TIME_OPTIONS).format(epochSecondsToDate(seconds))
}

export function formatUtcDate(seconds: number, locale: string): string {
  return dateFormat(locale, UTC_DATE_OPTIONS).format(epochSecondsToDate(seconds))
}

export function formatUtcDateTime(seconds: number, locale: string): string {
  return dateFormat(locale, UTC_DATE_TIME_OPTIONS).format(epochSecondsToDate(seconds))
}

export function formatShortDateTime(seconds: number, locale: string): string {
  return dateFormat(locale, SHORT_DATE_TIME_OPTIONS).format(epochSecondsToDate(seconds))
}

export function formatUtcChartTime(seconds: number, locale: string, showTime: boolean): string {
  return dateFormat(locale, showTime ? UTC_CHART_DATE_TIME_OPTIONS : UTC_CHART_DATE_OPTIONS).format(
    epochSecondsToDate(seconds),
  )
}

export function formatRelativeTime(
  seconds: number,
  locale: string,
  unitDisplay: "narrow" | "short" = "narrow",
): string {
  const elapsed = Math.max(0, epochSecondsNow() - seconds)
  const [value, unit] =
    elapsed < 60
      ? [Math.floor(elapsed), "second" as const]
      : elapsed < 3600
        ? [Math.floor(elapsed / 60), "minute" as const]
        : elapsed < 86400
          ? [Math.floor(elapsed / 3600), "hour" as const]
          : elapsed < 2592000
            ? [Math.floor(elapsed / 86400), "day" as const]
            : elapsed < 31536000
              ? [Math.floor(elapsed / 2592000), "month" as const]
              : [Math.floor(elapsed / 31536000), "year" as const]
  return numberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay,
    maximumFractionDigits: 0,
  }).format(value)
}

const BYTE_UNITS = ["B", "KiB", "MiB", "GiB", "TiB"] as const

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ""
  let value = bytes
  let index = 0
  while (value >= 1024 && index < BYTE_UNITS.length - 1) {
    value /= 1024
    index += 1
  }
  const unit = BYTE_UNITS[index] ?? "B"
  return index === 0 ? `${Math.round(value)} ${unit}` : `${value.toFixed(1)} ${unit}`
}

const DURATION_UNITS = [
  { divisor: 86_400_000, unit: "d" },
  { divisor: 3_600_000, unit: "h" },
  { divisor: 60_000, unit: "m" },
  { divisor: 1000, unit: "s" },
] as const

export const scaleDuration = (
  durationMs: number,
): { readonly value: number; readonly unit: string } => {
  for (const entry of DURATION_UNITS) {
    if (durationMs >= entry.divisor) {
      return { value: durationMs / entry.divisor, unit: entry.unit }
    }
  }
  return { value: durationMs, unit: "ms" }
}

export const formatDurationMs = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
}

const RANGE_UNIT_SECONDS = { h: 3600, d: 86_400, w: 604_800 } as const

export function resolveRangeWindow(
  range: string | undefined,
  start: number | undefined,
  end: number | undefined,
  now: Date = new Date(),
): { readonly start?: number; readonly end?: number } {
  if (range === undefined) return {}
  if (range === "custom") {
    if (start === undefined || end === undefined) return {}
    return { start, end }
  }
  const parsed = parseRelativeRange(range)
  if (parsed === undefined) return {}
  return {
    start: Math.floor(dateToEpochSeconds(now)) - parsed.count * RANGE_UNIT_SECONDS[parsed.unit],
  }
}
