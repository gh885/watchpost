import { SPAN_ID_PATTERN, type Event, type RawEvent } from "@watchpost/events/interfaces"
import { Option, Predicate } from "effect"

import { computeSpanHash, stableHash } from "./fingerprint.ts"
import type { PreparedTransaction, RawSpan } from "./model.ts"
import { BROWSER_TRACE_OPS } from "./span.ts"

const MAX_DETECTION_SPANS = 1000
const BROWSER_SDK_PREFIXES = [
  "sentry.javascript.browser",
  "sentry.javascript.react",
  "sentry.javascript.vue",
  "sentry.javascript.angular",
  "sentry.javascript.svelte",
  "sentry.javascript.nextjs",
]

const stringProp = (record: Record<string, unknown>, key: string): string | undefined => {
  const value = record[key]
  return typeof value === "string" && value.length > 0 ? value : undefined
}

const numberProp = (record: Record<string, unknown>, key: string): number | undefined => {
  const value = record[key]
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

const isBrowserTransaction = (
  event: Event,
  raw: RawEvent,
  traceOp: Option.Option<string>,
): boolean => {
  if (Option.exists(traceOp, (op) => BROWSER_TRACE_OPS.has(op))) return true
  const sdk = Predicate.isObject(raw.sdk) ? stringProp(raw.sdk, "name") : undefined
  if (sdk !== undefined && BROWSER_SDK_PREFIXES.some((prefix) => sdk.startsWith(prefix))) {
    return true
  }
  return event.platform === "javascript"
}

const fcpMsOf = (event: Event, raw: RawEvent): Option.Option<number> => {
  if (event.measurements?.fcp !== undefined) return Option.some(event.measurements.fcp)
  if (Predicate.isObject(raw.measurements) && Predicate.isObject(raw.measurements.fcp)) {
    return Option.fromUndefinedOr(numberProp(raw.measurements.fcp, "value"))
  }
  return Option.none()
}

const decodeRawSpan = (
  item: unknown,
  normalizedTimes: ReadonlyMap<string, readonly [start: number, end: number]>,
): RawSpan | undefined => {
  if (!Predicate.isObject(item)) return undefined
  const spanId = stringProp(item, "span_id")?.toLowerCase()
  if (spanId === undefined || !SPAN_ID_PATTERN.test(spanId)) return undefined
  const normalized = normalizedTimes.get(spanId)
  const start = normalized?.[0] ?? numberProp(item, "start_timestamp")
  const end = normalized?.[1] ?? numberProp(item, "timestamp")
  if (start === undefined || end === undefined) return undefined
  const rawParent = stringProp(item, "parent_span_id")?.toLowerCase()
  const parentSpanId =
    rawParent !== undefined && SPAN_ID_PATTERN.test(rawParent) && rawParent !== spanId
      ? Option.some(rawParent)
      : Option.none()
  const op = stringProp(item, "op") ?? ""
  const description = stringProp(item, "description") ?? ""
  const data = Predicate.isObject(item.data) ? item.data : {}
  const hash = stringProp(item, "hash") ?? computeSpanHash(op, description, data)
  return {
    spanId,
    parentSpanId,
    op,
    description,
    startTimestamp: start,
    timestamp: Math.max(start, end),
    data,
    hash,
  }
}

const compareSpanStart = (a: RawSpan, b: RawSpan) => a.startTimestamp - b.startTimestamp

const flattenSpanTree = (
  rootSpanId: Option.Option<string>,
  spans: readonly RawSpan[],
): readonly RawSpan[] => {
  const knownIds = new Set<string>(spans.map((span) => span.spanId))
  if (Option.isSome(rootSpanId)) knownIds.add(rootSpanId.value)
  const hasKnownParent = (span: RawSpan): boolean =>
    Option.isSome(span.parentSpanId) && knownIds.has(span.parentSpanId.value)
  const sortedRoots = spans.filter((span) => !hasKnownParent(span)).toSorted(compareSpanStart)
  const sortedByParent = new Map(
    [
      ...Map.groupBy(spans.filter(hasKnownParent), (span) => Option.getOrNull(span.parentSpanId)),
    ].map(([parentId, children]) => [parentId, children.toSorted(compareSpanStart)]),
  )

  const ordered: RawSpan[] = []
  const visited = new Set<string>()
  const walk = (span: RawSpan) => {
    if (visited.has(span.spanId)) return
    visited.add(span.spanId)
    ordered.push(span)
    for (const child of sortedByParent.get(span.spanId) ?? []) walk(child)
  }
  if (Option.isSome(rootSpanId)) {
    for (const child of sortedByParent.get(rootSpanId.value) ?? []) walk(child)
  }
  for (const root of sortedRoots) walk(root)
  for (const span of spans) walk(span)
  return ordered
}

export const prepareTransaction = (event: Event, raw: RawEvent): PreparedTransaction => {
  const trace = event.contexts?.trace
  const rootSpanId = trace?.span_id?.toLowerCase()
  const transactionStart = event.start_timestamp ?? event.timestamp
  const transactionEnd = Math.max(transactionStart, event.timestamp)
  const transactionName = event.transaction ?? ""
  const transactionOp = Option.fromUndefinedOr(trace?.op)
  const rootSpan: Option.Option<RawSpan> =
    rootSpanId !== undefined && SPAN_ID_PATTERN.test(rootSpanId)
      ? Option.some({
          spanId: rootSpanId,
          parentSpanId: Option.none(),
          op: Option.getOrElse(transactionOp, () => ""),
          description: transactionName,
          startTimestamp: transactionStart,
          timestamp: transactionEnd,
          data: {},
          hash: stableHash(`${Option.getOrElse(transactionOp, () => "")}:${transactionName}`),
        })
      : Option.none()
  const normalizedTimes = new Map<string, readonly [number, number]>()
  for (const span of event.spans ?? []) {
    const id = span.span_id.toLowerCase()
    if (!normalizedTimes.has(id)) normalizedTimes.set(id, [span.start_timestamp, span.timestamp])
  }
  const rawSpans = Array.isArray(raw.spans) ? raw.spans.slice(0, MAX_DETECTION_SPANS) : []
  const decoded: RawSpan[] = []
  const seen = new Set<string>(
    Option.match(rootSpan, { onNone: () => [], onSome: (span) => [span.spanId] }),
  )
  for (const item of rawSpans) {
    const span = decodeRawSpan(item, normalizedTimes)
    if (span === undefined || seen.has(span.spanId)) continue
    seen.add(span.spanId)
    decoded.push(span)
  }
  return {
    rootSpan,
    spans: flattenSpanTree(
      Option.map(rootSpan, (span) => span.spanId),
      decoded,
    ),
    transactionName,
    transactionOp,
    transactionStart,
    transactionDurationMs: Math.max(0, (transactionEnd - transactionStart) * 1000),
    fcpMs: fcpMsOf(event, raw),
    isBrowser: isBrowserTransaction(event, raw, transactionOp),
  }
}
