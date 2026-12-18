export type DateBound = {
  readonly at: number
  readonly inclusive: boolean
}

export type DateRange = {
  readonly from?: DateBound
  readonly to?: DateBound
  readonly notEqual?: number
}

const NUMERIC_VALUE_PATTERN = /^(-?\d+(?:\.\d+)?)([kmb])?$/i
const RELATIVE_DATE_PATTERN = /^([+-])(\d+)([wdhm])$/
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})?$/
const UNIX_SECONDS_PATTERN = /^\d+(?:\.\d+)?$/

const NUMERIC_MULTIPLIERS: Readonly<Record<string, number>> = {
  k: 1_000,
  m: 1_000_000,
  b: 1_000_000_000,
}

const UNIT_SECONDS: Readonly<Record<string, number>> = {
  m: 60,
  h: 3600,
  d: 86400,
  w: 7 * 86400,
}

export const parseNumericValue = (raw: string): number | null => {
  const match = NUMERIC_VALUE_PATTERN.exec(raw)
  if (match === null) return null
  const base = Number(match[1])
  const suffix = match[2]?.toLowerCase()
  const value = base * (suffix === undefined ? 1 : (NUMERIC_MULTIPLIERS[suffix] ?? Number.NaN))
  return Number.isFinite(value) ? value : null
}

export const parseRelativeDate = (
  raw: string,
): { readonly sign: "+" | "-"; readonly seconds: number } | null => {
  const match = RELATIVE_DATE_PATTERN.exec(raw)
  if (match === null) return null
  const count = Number(match[2])
  const unit = match[3] ?? ""
  const seconds = count * (UNIT_SECONDS[unit] ?? Number.NaN)
  if (!Number.isFinite(seconds)) return null
  return { sign: match[1] === "-" ? "-" : "+", seconds }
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
    const normalized = /(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? raw : `${raw}Z`
    const parsed = Date.parse(normalized)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (UNIX_SECONDS_PATTERN.test(raw)) {
    const parsed = Number(raw) * 1000
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export const specificDateRange = (raw: string): DateRange | null => {
  const dateOnly = parseDateOnly(raw)
  if (dateOnly !== null) {
    return {
      from: { at: dateOnly, inclusive: true },
      to: { at: dateOnly + 86400 * 1000, inclusive: false },
    }
  }
  const at = parseDateTimestamp(raw)
  if (at === null) return null
  return {
    from: { at: at - 5 * 60 * 1000, inclusive: true },
    to: { at: at + 6 * 60 * 1000, inclusive: false },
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
