const dateFormats = new Map<string, Intl.DateTimeFormat>()
const numberFormats = new Map<string, Intl.NumberFormat>()
const utcTimeZoneNames = new Map<string, string>()

function cachedDate(key: string, locale: string, options: Intl.DateTimeFormatOptions) {
  const existing = dateFormats.get(key)
  if (existing !== undefined) return existing
  const formatter = new Intl.DateTimeFormat(locale, options)
  dateFormats.set(key, formatter)
  return formatter
}

function cachedNumber(key: string, locale: string, options: Intl.NumberFormatOptions) {
  const existing = numberFormats.get(key)
  if (existing !== undefined) return existing
  const formatter = new Intl.NumberFormat(locale, options)
  numberFormats.set(key, formatter)
  return formatter
}

export function dateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  return cachedDate(JSON.stringify([locale, options]), locale, options)
}

export function numberFormat(
  locale: string,
  options: Intl.NumberFormatOptions = {},
): Intl.NumberFormat {
  return cachedNumber(JSON.stringify([locale, options]), locale, options)
}

const MEDIUM_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  dateStyle: "medium",
  timeStyle: "short",
}

const UTC_FULL_DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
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

const UTC_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
}

const UTC_HOUR_MINUTE_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
}

const UTC_TREND_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "UTC",
  timeZoneName: "short",
}

const COMPACT_NUMBER_OPTIONS: Intl.NumberFormatOptions = { notation: "compact" }
const COMPACT_COUNT_OPTIONS: Intl.NumberFormatOptions = {
  notation: "compact",
  maximumFractionDigits: 1,
}
const STANDARD_COUNT_OPTIONS: Intl.NumberFormatOptions = {
  notation: "standard",
  maximumFractionDigits: 1,
}

export const mediumDateTimeFormat = (locale: string) =>
  cachedDate(`m:${locale}`, locale, MEDIUM_DATE_TIME_OPTIONS)

export const utcFullDateTimeFormat = (locale: string) =>
  cachedDate(`uf:${locale}`, locale, UTC_FULL_DATE_TIME_OPTIONS)

export const shortDateTimeFormat = (locale: string) =>
  cachedDate(`s:${locale}`, locale, SHORT_DATE_TIME_OPTIONS)

export const utcDateFormat = (locale: string) =>
  cachedDate(`ud:${locale}`, locale, UTC_DATE_OPTIONS)

export const utcHourMinuteFormat = (locale: string) =>
  cachedDate(`uhm:${locale}`, locale, UTC_HOUR_MINUTE_OPTIONS)

export const utcTrendDateFormat = (locale: string) =>
  cachedDate(`utd:${locale}`, locale, UTC_TREND_DATE_OPTIONS)

export const utcTimeZoneLabel = (locale: string): string | undefined => {
  const cached = utcTimeZoneNames.get(locale)
  if (cached !== undefined) return cached
  const value = cachedDate(`utz:${locale}`, locale, { timeZone: "UTC", timeZoneName: "short" })
    .formatToParts(new Date(0))
    .find((part) => part.type === "timeZoneName")?.value
  if (value !== undefined) utcTimeZoneNames.set(locale, value)
  return value
}

export const compactNumberFormat = (locale: string) =>
  cachedNumber(`c:${locale}`, locale, COMPACT_NUMBER_OPTIONS)

export const formatCompactCount = (locale: string, count: number): string =>
  cachedNumber(
    count >= 1000 ? `cc:${locale}` : `sc:${locale}`,
    locale,
    count >= 1000 ? COMPACT_COUNT_OPTIONS : STANDARD_COUNT_OPTIONS,
  ).format(count)

export const unitNumberFormat = (
  locale: string,
  unit: "second" | "minute" | "hour" | "day" | "month" | "year",
  unitDisplay: "narrow" | "short",
) =>
  cachedNumber(`u:${locale}:${unit}:${unitDisplay}`, locale, {
    style: "unit",
    unit,
    unitDisplay,
    maximumFractionDigits: 0,
  })

const PERCENT_OPTIONS: Intl.NumberFormatOptions = {
  style: "percent",
  maximumFractionDigits: 0,
}

export const percentFormat = (locale: string) =>
  cachedNumber(`p:${locale}`, locale, PERCENT_OPTIONS)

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
