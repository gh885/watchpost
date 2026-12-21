import type { Event, RawEvent } from "@watchpost/events/interfaces"

import {
  PERFORMANCE_PROBLEM_TITLES,
  type DetectedPerformanceProblem,
  type PerformanceProblemEvidenceData,
  type PerformanceProblemType,
  type PreparedTransaction,
  type RawSpan,
} from "./model.ts"

const MAX_EVIDENCE_LENGTH = 2000
const MAX_DETECTION_SPANS = 1000
const SPAN_ID_PATTERN = /^[0-9a-f]{16}$/iu
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu
const HASH_SEGMENT_PATTERN = /\b[0-9a-f]{16,64}\b/giu
const INT_PATTERN = /-?\b\d+\b/gu
const SQL_SINGLE_QUOTED = /'(?:''|[^'])*'/gu
const SQL_NUMBER = /\b\d+(?:\.\d+)?\b/gu
const SQL_BOOL = /\b(?:true|false)\b/giu
const SQL_IN_LIST = /\bIN\s*\(\s*\?(?:\s*,\s*\?)*\s*\)/giu
const SQL_WHITESPACE = /\s+/gu
const BROWSER_SDK_PREFIXES = [
  "sentry.javascript.browser",
  "sentry.javascript.react",
  "sentry.javascript.vue",
  "sentry.javascript.angular",
  "sentry.javascript.svelte",
  "sentry.javascript.nextjs",
]
const BROWSER_TRACE_OPS = new Set(["pageload", "navigation", "ui.load", "ui.action"])
const REDIS_OPS = new Set(["db.redis", "db.cache", "cache.get", "cache.put"])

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

const stableHash = (input: string): string => {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")
}

const normalizeSql = (description: string): string =>
  description
    .replace(SQL_SINGLE_QUOTED, "?")
    .replace(SQL_NUMBER, "?")
    .replace(SQL_BOOL, "?")
    .replace(SQL_IN_LIST, "IN (?)")
    .replace(SQL_WHITESPACE, " ")
    .trim()

export const parameterizeUrl = (rawUrl: string): string => {
  try {
    const parsed = new URL(rawUrl, "http://placeholder.local")
    const path = parsed.pathname
      .replace(UUID_PATTERN, "*")
      .replace(HASH_SEGMENT_PATTERN, "*")
      .replace(INT_PATTERN, "*")
    return parsed.hostname === "placeholder.local"
      ? path
      : `${parsed.protocol}//${parsed.host}${path}`
  } catch {
    return rawUrl.split("?")[0]?.replace(UUID_PATTERN, "*").replace(INT_PATTERN, "*") ?? rawUrl
  }
}

export const extractUrlFromSpan = (span: RawSpan): string => {
  const fromData = spanStringData(span, ["url", "http.url"])
  if (fromData !== undefined) return fromData
  const trimmed = span.description.trim()
  const parts = trimmed.split(/\s+/u)
  if (parts.length >= 2 && /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/iu.test(parts[0] ?? "")) {
    return parts[1] ?? ""
  }
  return trimmed
}

export const extractHost = (rawUrl: string): string => {
  try {
    const parsed = new URL(rawUrl, "http://placeholder.local")
    return parsed.hostname === "placeholder.local" ? "" : parsed.host.toLowerCase()
  } catch {
    return ""
  }
}

export const extractPathname = (rawUrl: string): string => {
  try {
    return new URL(rawUrl, "http://placeholder.local").pathname
  } catch {
    return rawUrl.split("?")[0] ?? rawUrl
  }
}

const computeSpanHash = (
  op: string,
  description: string,
  data: Record<string, unknown>,
): string => {
  if (op.startsWith("db")) {
    return stableHash(`${op}:${normalizeSql(description)}`)
  }
  if (op.startsWith("http")) {
    const method = stringProp(data, "http.method") ?? description.trim().split(/\s+/u)[0] ?? ""
    const url =
      stringProp(data, "url") ??
      stringProp(data, "http.url") ??
      description.trim().split(/\s+/u)[1] ??
      description
    return stableHash(`${op}:${method.toUpperCase()}:${parameterizeUrl(url)}`)
  }
  if (op.startsWith("resource.")) {
    return stableHash(`${op}:${parameterizeUrl(description)}`)
  }
  return stableHash(`${op}:${description}`)
}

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

const spanStringData = (span: RawSpan, keys: readonly string[]): string | undefined => {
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

const truncateEvidence = (value: string): string =>
  value.length <= MAX_EVIDENCE_LENGTH ? value : value.slice(0, MAX_EVIDENCE_LENGTH)

const formatSpanEvidence = (op: string, description: string): string =>
  truncateEvidence(op === "" ? description : `${op} - ${description}`)

export const buildProblem = (input: {
  readonly type: PerformanceProblemType
  readonly fingerprint: string
  readonly op: string
  readonly subtitle: string
  readonly transactionName: string
  readonly parentSpanIds?: readonly string[]
  readonly causeSpanIds?: readonly string[]
  readonly offenderSpanIds: readonly string[]
  readonly repeatingSpan?: RawSpan
  readonly numRepeatingSpans?: number
  readonly slowSpanDuration?: number
  readonly transactionDuration?: number
  readonly fcp?: number
}): DetectedPerformanceProblem => {
  const subtitle = truncateEvidence(input.subtitle)
  const repeatingCompact =
    input.repeatingSpan !== undefined
      ? truncateEvidence(input.repeatingSpan.description)
      : undefined
  const repeatingFull =
    input.repeatingSpan !== undefined
      ? formatSpanEvidence(input.repeatingSpan.op, input.repeatingSpan.description)
      : undefined
  const evidenceData: PerformanceProblemEvidenceData = {
    op: input.op,
    transaction_name: input.transactionName,
    parent_span_ids: input.parentSpanIds ?? [],
    cause_span_ids: input.causeSpanIds ?? [],
    offender_span_ids: input.offenderSpanIds,
    ...(repeatingFull !== undefined ? { repeating_spans: repeatingFull } : {}),
    ...(repeatingCompact !== undefined ? { repeating_spans_compact: repeatingCompact } : {}),
    ...(input.numRepeatingSpans !== undefined
      ? { num_repeating_spans: input.numRepeatingSpans }
      : {}),
    ...(input.slowSpanDuration !== undefined ? { slow_span_duration: input.slowSpanDuration } : {}),
    ...(input.transactionDuration !== undefined
      ? { transaction_duration: input.transactionDuration }
      : {}),
    ...(input.fcp !== undefined ? { fcp: input.fcp } : {}),
  }
  return {
    type: input.type,
    title: PERFORMANCE_PROBLEM_TITLES[input.type],
    subtitle,
    fingerprint: input.fingerprint,
    op: input.op,
    evidenceData,
    evidenceDisplay: [
      {
        name: "Offending Spans",
        value: formatSpanEvidence(input.op, subtitle),
        important: true,
      },
    ],
  }
}
