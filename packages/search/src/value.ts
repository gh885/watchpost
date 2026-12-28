import type { ValueNumberToken, ValueRelativeDateToken } from "@sentry/search-syntax/parser"
import { Duration } from "effect"

export type RelativeDate = {
  readonly sign: ValueRelativeDateToken["sign"]
  readonly seconds: number
}

export type DateBound = {
  readonly at: number
  readonly inclusive: boolean
}

export type DateRange = {
  readonly from?: DateBound
  readonly to?: DateBound
  readonly notEqual?: number
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/u
const DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/u
const UNIX_SECONDS_PATTERN = /^\d+(?:\.\d+)?$/u

const NUMERIC_MULTIPLIERS: Readonly<Record<string, number>> = {
  k: 1_000,
  m: 1_000_000,
  b: 1_000_000_000,
}

const RELATIVE_DATE_UNIT_SECONDS: Readonly<Record<ValueRelativeDateToken["unit"], number>> = {
  m: Duration.toSeconds(Duration.minutes(1)),
  h: Duration.toSeconds(Duration.hours(1)),
  d: Duration.toSeconds(Duration.days(1)),
  w: Duration.toSeconds(Duration.weeks(1)),
}

const DAY_MILLIS = Duration.toMillis(Duration.days(1))
const SPECIFIC_DATE_BEFORE_MILLIS = Duration.toMillis(Duration.minutes(5))
const SPECIFIC_DATE_AFTER_MILLIS = Duration.toMillis(Duration.minutes(6))

export const numericTokenValue = (
  token: Pick<ValueNumberToken, "value" | "unit">,
): number | null => {
  if (token.value === "") return null
  const base = Number(token.value)
  if (!Number.isFinite(base)) return null
  const unit = token.unit?.toLowerCase()
  if (unit === undefined || unit === "") return base
  const multiplier = NUMERIC_MULTIPLIERS[unit]
  if (multiplier === undefined) return null
  const value = base * multiplier
  return Number.isFinite(value) ? value : null
}

export const relativeDateTokenValue = (
  token: Pick<ValueRelativeDateToken, "sign" | "unit" | "value">,
): RelativeDate | null => {
  if (token.value === "") return null
  const count = Number(token.value)
  const seconds = count * RELATIVE_DATE_UNIT_SECONDS[token.unit]
  if (!Number.isFinite(seconds)) return null
  return { sign: token.sign, seconds }
}

const parseDateOnly = (value: string): number | null => {
  const match = DATE_ONLY_PATTERN.exec(value)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const at = Date.UTC(year, month - 1, day)
  const parsed = new Date(at)
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null
  }
  return at
}

const parseDateTimestamp = (raw: string): number | null => {
  const dateOnly = parseDateOnly(raw)
  if (dateOnly !== null) return dateOnly
  if (DATE_TIME_PATTERN.test(raw)) {
    const normalized = /(?:Z|[+-]\d{2}:\d{2})$/u.test(raw) ? raw : `${raw}Z`
    const parsed = Date.parse(normalized)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (UNIX_SECONDS_PATTERN.test(raw)) {
    const parsed = Duration.toMillis(Duration.seconds(Number(raw)))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export const specificDateRange = (raw: string): DateRange | null => {
  const dateOnly = parseDateOnly(raw)
  if (dateOnly !== null) {
    return {
      from: { at: dateOnly, inclusive: true },
      to: { at: dateOnly + DAY_MILLIS, inclusive: false },
    }
  }
  const at = parseDateTimestamp(raw)
  if (at === null) return null
  return {
    from: { at: at - SPECIFIC_DATE_BEFORE_MILLIS, inclusive: true },
    to: { at: at + SPECIFIC_DATE_AFTER_MILLIS, inclusive: false },
  }
}

export const comparisonDateRange = (operator: string, raw: string): DateRange | null => {
  const at = parseDateTimestamp(raw)
  if (at === null) return null
  switch (operator === "" ? "=" : operator) {
    case "=":
      return { from: { at, inclusive: true }, to: { at, inclusive: true } }
    case "!=":
      return { notEqual: at }
    case ">":
      return { from: { at, inclusive: false } }
    case ">=":
      return { from: { at, inclusive: true } }
    case "<":
      return { to: { at, inclusive: false } }
    case "<=":
      return { to: { at, inclusive: true } }
    default:
      return null
  }
}
