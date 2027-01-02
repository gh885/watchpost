import { DateTime, Option, Predicate, type Struct } from "effect"

import type { Event, RawEvent, Span } from "../model.ts"

const MINIMUM_CLOCK_DRIFT_SECONDS = 55 * 60

export const parseSentAt = (sentAt: Option.Option<string>): Option.Option<number> =>
  Option.flatMap(sentAt, (raw) => {
    const trimmed = raw.trim()
    if (trimmed === "") return Option.none()
    const parsed = DateTime.make(trimmed)
    if (Option.isNone(parsed)) return Option.none()
    const seconds = DateTime.toEpochMillis(parsed.value) / 1000
    return Number.isFinite(seconds) && seconds >= 0 ? Option.some(seconds) : Option.none()
  })

export const computeClockDrift = (sentAt: Option.Option<number>, receivedAt: number): number => {
  if (Option.isNone(sentAt)) return 0
  const drift = receivedAt - sentAt.value
  return Math.abs(drift) >= MINIMUM_CLOCK_DRIFT_SECONDS ? drift : 0
}

const parseRawTimestampMs = (value: unknown): Option.Option<number> => {
  if (typeof value === "number")
    return Number.isFinite(value) ? Option.some(value * 1000) : Option.none()
  if (typeof value !== "string") return Option.none()
  const trimmed = value.trim()
  if (trimmed === "") return Option.none()
  return Option.map(DateTime.make(trimmed), DateTime.toEpochMillis)
}

const shiftRawTimestamp = (value: unknown, drift: number): unknown => {
  const parsed = parseRawTimestampMs(value)
  if (Option.isNone(parsed)) return value
  const shiftedMs = parsed.value + drift * 1000
  if (typeof value === "number") return shiftedMs / 1000
  const shifted = new Date(shiftedMs)
  return Number.isFinite(shifted.getTime()) ? shifted.toISOString() : value
}

const shiftSpan = (span: Span, drift: number): Span => ({
  ...span,
  start_timestamp: span.start_timestamp + drift,
  timestamp: span.timestamp + drift,
})

const shiftBreadcrumb = (item: unknown, drift: number): unknown => {
  if (!Predicate.isObject(item)) return item
  if (Option.isNone(parseRawTimestampMs(item.timestamp))) return item
  return { ...item, timestamp: shiftRawTimestamp(item.timestamp, drift) }
}

const shiftRawBreadcrumbs = (raw: RawEvent, drift: number): RawEvent => {
  const breadcrumbs = raw.breadcrumbs
  if (Array.isArray(breadcrumbs)) {
    return {
      ...raw,
      breadcrumbs: breadcrumbs.map((entry) => shiftBreadcrumb(entry, drift)),
    }
  }
  if (Predicate.isObject(breadcrumbs) && Array.isArray(breadcrumbs.values)) {
    return {
      ...raw,
      breadcrumbs: {
        ...breadcrumbs,
        values: breadcrumbs.values.map((entry) => shiftBreadcrumb(entry, drift)),
      },
    }
  }
  return raw
}

const shiftRawSpan = (item: unknown, drift: number): unknown => {
  if (!Predicate.isObject(item)) return item
  const start = item.start_timestamp
  const end = item.timestamp
  const shiftStart = Option.isSome(parseRawTimestampMs(start))
  const shiftEnd = Option.isSome(parseRawTimestampMs(end))
  if (!shiftStart && !shiftEnd) return item
  const shifted = { ...item }
  if (shiftStart) shifted.start_timestamp = shiftRawTimestamp(start, drift)
  if (shiftEnd) shifted.timestamp = shiftRawTimestamp(end, drift)
  return shifted
}

const shiftRawSpans = (raw: RawEvent, drift: number): RawEvent =>
  Array.isArray(raw.spans)
    ? { ...raw, spans: raw.spans.map((entry) => shiftRawSpan(entry, drift)) }
    : raw

export const applyClockDrift = (
  event: Event,
  raw: RawEvent,
  drift: number,
): { readonly event: Event; readonly raw: RawEvent } => {
  if (drift === 0) return { event, raw }
  const shiftedEvent: Struct.Mutable<Event> = { ...event, timestamp: event.timestamp + drift }
  if (event.start_timestamp !== undefined)
    shiftedEvent.start_timestamp = event.start_timestamp + drift
  if (event.spans !== undefined)
    shiftedEvent.spans = event.spans.map((span) => shiftSpan(span, drift))
  return {
    event: shiftedEvent,
    raw: shiftRawSpans(shiftRawBreadcrumbs(raw, drift), drift),
  }
}
