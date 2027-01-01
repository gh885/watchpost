import {
  dateToEpochSeconds,
  epochSecondsNow,
  epochSecondsToDate,
  parseRelativeRange,
  relativeRangeStartSeconds,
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

const RELATIVE_TIME_UNITS = [
  { unit: "second", seconds: 1 },
  { unit: "minute", seconds: 60 },
  { unit: "hour", seconds: 3600 },
  { unit: "day", seconds: 86400 },
  { unit: "month", seconds: 2592000 },
  { unit: "year", seconds: 31536000 },
] as const

export function formatRelativeTime(
  seconds: number,
  locale: string,
  unitDisplay: "narrow" | "short" = "narrow",
): string {
  const elapsed = Math.max(0, epochSecondsNow() - seconds)
  let selected: (typeof RELATIVE_TIME_UNITS)[number] = RELATIVE_TIME_UNITS[0]
  for (const candidate of RELATIVE_TIME_UNITS) {
    if (elapsed < candidate.seconds) break
    selected = candidate
  }
  return numberFormat(locale, {
    style: "unit",
    unit: selected.unit,
    unitDisplay,
    maximumFractionDigits: 0,
  }).format(Math.floor(elapsed / selected.seconds))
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
    start: relativeRangeStartSeconds(parsed, Math.floor(dateToEpochSeconds(now))),
  }
}
