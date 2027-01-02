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

const shiftSpan = (span: Span, drift: number): Span => ({
  ...span,
  start_timestamp: span.start_timestamp + drift,
  timestamp: span.timestamp + drift,
})

const shiftBreadcrumb = (item: unknown, drift: number): unknown => {
  if (!Predicate.isObject(item)) return item
  const ts = item.timestamp
  if (typeof ts !== "number" || !Number.isFinite(ts)) return item
  return { ...item, timestamp: ts + drift }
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
  const shiftStart = typeof start === "number" && Number.isFinite(start)
  const shiftEnd = typeof end === "number" && Number.isFinite(end)
  if (!shiftStart && !shiftEnd) return item
  const shifted = { ...item }
  if (shiftStart) shifted.start_timestamp = start + drift
  if (shiftEnd) shifted.timestamp = end + drift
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
