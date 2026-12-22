import type { Event, RawEvent } from "@watchpost/events/interfaces"

import { computeSpanHash, stableHash } from "./fingerprint.ts"
import type { PreparedTransaction, RawSpan } from "./model.ts"

const MAX_DETECTION_SPANS = 1000
const SPAN_ID_PATTERN = /^[0-9a-f]{16}$/iu
const BROWSER_SDK_PREFIXES = [
  "sentry.javascript.browser",
  "sentry.javascript.react",
  "sentry.javascript.vue",
  "sentry.javascript.angular",
  "sentry.javascript.svelte",
  "sentry.javascript.nextjs",
]
const BROWSER_TRACE_OPS = new Set(["pageload", "navigation", "ui.load", "ui.action"])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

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
  traceOp: string | undefined,
): boolean => {
  if (traceOp !== undefined && BROWSER_TRACE_OPS.has(traceOp)) return true
  const sdk = isRecord(raw.sdk) ? stringProp(raw.sdk, "name") : undefined
  if (sdk !== undefined && BROWSER_SDK_PREFIXES.some((prefix) => sdk.startsWith(prefix))) {
    return true
  }
  return event.platform === "javascript"
}

const fcpMsOf = (event: Event, raw: RawEvent): number | undefined => {
  if (event.measurements?.fcp !== undefined) return event.measurements.fcp
  if (isRecord(raw.measurements) && isRecord(raw.measurements.fcp)) {
    return numberProp(raw.measurements.fcp, "value")
  }
  return undefined
}

const decodeRawSpan = (
  item: unknown,
  normalizedTimes: ReadonlyMap<string, readonly [start: number, end: number]>,
): RawSpan | undefined => {
  if (!isRecord(item)) return undefined
  const spanId = stringProp(item, "span_id")?.toLowerCase()
  if (spanId === undefined || !SPAN_ID_PATTERN.test(spanId)) return undefined
  const normalized = normalizedTimes.get(spanId)
  const start = normalized?.[0] ?? numberProp(item, "start_timestamp")
  const end = normalized?.[1] ?? numberProp(item, "timestamp")
  if (start === undefined || end === undefined) return undefined
  const rawParent = stringProp(item, "parent_span_id")?.toLowerCase()
  const parentSpanId =
    rawParent !== undefined && SPAN_ID_PATTERN.test(rawParent) && rawParent !== spanId
      ? rawParent
      : undefined
  const op = stringProp(item, "op") ?? ""
  const description = stringProp(item, "description") ?? ""
  const data = isRecord(item.data) ? item.data : {}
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
  rootSpanId: string | undefined,
  spans: readonly RawSpan[],
): readonly RawSpan[] => {
  const byParent = new Map<string, RawSpan[]>()
  const knownIds = new Set<string>(spans.map((span) => span.spanId))
  if (rootSpanId !== undefined) knownIds.add(rootSpanId)
  const roots: RawSpan[] = []
  for (const span of spans) {
    if (span.parentSpanId === undefined || !knownIds.has(span.parentSpanId)) {
      roots.push(span)
    } else {
      const bucket = byParent.get(span.parentSpanId)
      if (bucket === undefined) byParent.set(span.parentSpanId, [span])
      else bucket.push(span)
    }
  }
  const sortedRoots = roots.toSorted(compareSpanStart)
  const sortedByParent = new Map<string, readonly RawSpan[]>()
  for (const [parentId, children] of byParent.entries()) {
    sortedByParent.set(parentId, children.toSorted(compareSpanStart))
  }

  const ordered: RawSpan[] = []
  const visited = new Set<string>()
  const walk = (span: RawSpan) => {
    if (visited.has(span.spanId)) return
    visited.add(span.spanId)
    ordered.push(span)
    for (const child of sortedByParent.get(span.spanId) ?? []) walk(child)
  }
  if (rootSpanId !== undefined) {
    for (const child of sortedByParent.get(rootSpanId) ?? []) walk(child)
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
  const transactionOp = trace?.op
  const rootSpan: RawSpan | undefined =
    rootSpanId !== undefined && SPAN_ID_PATTERN.test(rootSpanId)
      ? {
          spanId: rootSpanId,
          parentSpanId: undefined,
          op: transactionOp ?? "",
          description: transactionName,
          startTimestamp: transactionStart,
          timestamp: transactionEnd,
          data: {},
          hash: stableHash(`${transactionOp ?? ""}:${transactionName}`),
        }
      : undefined
  const normalizedTimes = new Map<string, readonly [number, number]>()
  for (const span of event.spans ?? []) {
    const id = span.span_id.toLowerCase()
    if (!normalizedTimes.has(id)) normalizedTimes.set(id, [span.start_timestamp, span.timestamp])
  }
  const rawSpans = Array.isArray(raw.spans) ? raw.spans.slice(0, MAX_DETECTION_SPANS) : []
  const decoded: RawSpan[] = []
  const seen = new Set<string>(rootSpan !== undefined ? [rootSpan.spanId] : [])
  for (const item of rawSpans) {
    const span = decodeRawSpan(item, normalizedTimes)
    if (span === undefined || seen.has(span.spanId)) continue
    seen.add(span.spanId)
    decoded.push(span)
  }
  return {
    rootSpan,
    spans: flattenSpanTree(rootSpan?.spanId, decoded),
    transactionName,
    transactionOp,
    transactionStart,
    transactionDurationMs: Math.max(0, (transactionEnd - transactionStart) * 1000),
    fcpMs: fcpMsOf(event, raw),
    isBrowser: isBrowserTransaction(event, raw, transactionOp),
  }
}
