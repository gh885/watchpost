import {
  mediumDateTimeFormat,
  shortDateTimeFormat,
  unitNumberFormat,
  utcFullDateTimeFormat,
} from "./intl.ts"

const RANGE_UNIT_HOURS: Record<string, number> = { h: 1, d: 24, w: 168 }

export function formatTime(seconds: number, locale: string): string {
  return mediumDateTimeFormat(locale).format(new Date(seconds * 1000))
}

export function formatUtcTime(seconds: number, locale: string): string {
  return `${utcFullDateTimeFormat(locale).format(new Date(seconds * 1000))} UTC`
}

export function formatRelativeTime(
  seconds: number,
  locale: string,
  unitDisplay: "narrow" | "short" = "narrow",
): string {
  const elapsed = Math.max(0, Date.now() / 1000 - seconds)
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
  return unitNumberFormat(locale, unit, unitDisplay).format(value)
}

export function formatShortDate(seconds: number, locale: string): string {
  return shortDateTimeFormat(locale).format(new Date(seconds * 1000))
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
  const unit = RANGE_UNIT_HOURS[range.slice(-1)]
  const amount = Number.parseInt(range, 10)
  if (unit === undefined || !Number.isFinite(amount)) return {}
  return { start: Math.floor(now.getTime() / 1000) - amount * unit * 3600 }
}
