import type { RawSpan } from "./model.ts"

const REDIS_OPS = new Set(["db.redis", "db.cache", "cache.get", "cache.put"])

export const BROWSER_TRACE_OPS = new Set(["pageload", "navigation", "ui.load", "ui.action"])
export const EXTENSION_REGEX = /\.([a-zA-Z0-9]+)\/?(?:\?.*)?$/u

export const spanNumericData = (span: RawSpan, keys: readonly string[]): number | undefined => {
  for (const key of keys) {
    const value = span.data[key]
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string" && value.trim() !== "") {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

export const spanBooleanData = (span: RawSpan, keys: readonly string[]): boolean => {
  for (const key of keys) {
    if (span.data[key] === true) return true
  }
  return false
}

export const spanStringData = (span: RawSpan, keys: readonly string[]): string | undefined => {
  for (const key of keys) {
    const value = span.data[key]
    if (typeof value === "string" && value.length > 0) return value
  }
  return undefined
}

export const spanDurationMs = (span: RawSpan): number =>
  Math.max(0, (span.timestamp - span.startTimestamp) * 1000)

export const totalDurationMs = (spans: readonly RawSpan[]): number =>
  spans.reduce((sum, span) => sum + spanDurationMs(span), 0)

export const maxDurationMs = (spans: readonly RawSpan[]): number =>
  spans.reduce((max, span) => Math.max(max, spanDurationMs(span)), 0)

export const spansOverlap = (prev: RawSpan, next: RawSpan): boolean =>
  next.startTimestamp < prev.timestamp

export const durationBetweenMs = (prev: RawSpan, next: RawSpan): number =>
  (next.startTimestamp - prev.timestamp) * 1000

const isRedisSpan = (span: RawSpan): boolean => {
  if (REDIS_OPS.has(span.op)) return true
  const system = spanStringData(span, ["db.system"])
  return system?.toLowerCase() === "redis"
}

export const isCachedSpan = (span: RawSpan): boolean =>
  spanBooleanData(span, ["cache.hit", "db.cached"])

export const isDbSpan = (span: RawSpan): boolean =>
  span.op.startsWith("db") &&
  !span.op.startsWith("db.connection") &&
  !span.op.startsWith("db.cursor") &&
  !isRedisSpan(span)
