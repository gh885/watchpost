import { fromUnixTime, intlFormat } from "date-fns"

const RANGE_UNIT_HOURS: Record<string, number> = { h: 1, d: 24, w: 168 }

export function formatTime(seconds: number, locale: string): string {
  return intlFormat(fromUnixTime(seconds), { dateStyle: "medium", timeStyle: "short" }, { locale })
}

export function formatUtcTime(seconds: number, locale: string): string {
  const value = intlFormat(
    fromUnixTime(seconds),
    {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "UTC",
    },
    { locale },
  )
  return `${value} UTC`
}

export function resolveRangeWindow(
  range: string | undefined,
  start: number | undefined,
  end: number | undefined,
  now: Date = new Date(),
): { readonly start?: number; readonly end?: number } {
  if (range === undefined) return {}
  if (range === "custom") {
    return start === undefined || end === undefined ? {} : { start, end }
  }
  const unit = RANGE_UNIT_HOURS[range.slice(-1)]
  const amount = Number.parseInt(range, 10)
  if (unit === undefined || !Number.isFinite(amount)) return {}
  return { start: Math.floor(now.getTime() / 1000) - amount * unit * 3600 }
}
