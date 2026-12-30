import { SPAN_ID_PATTERN, type Event, type RawEvent } from "@watchpost/events/interfaces"
import { Option, Schema, SchemaGetter } from "effect"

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

const passthroughEncode = <T, E>() => SchemaGetter.passthrough<T, E>({ strict: false })

const nonEmptyStringSchema = Schema.String.check(Schema.isMinLength(1))

const spanIdSchema = Schema.String.pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((value: string) => value.toLowerCase()),
    encode: passthroughEncode(),
  }),
  Schema.check(Schema.isPattern(SPAN_ID_PATTERN)),
)

const lenient = <A>(schema: Schema.ConstraintDecoder<A>) =>
  Schema.Unknown.pipe(
    Schema.decodeTo(Schema.UndefinedOr(schema), {
      decode: SchemaGetter.transform((value: unknown) =>
        Option.getOrUndefined(Schema.decodeUnknownOption(schema)(value)),
      ),
      encode: passthroughEncode(),
    }),
  )

const rawSpanSchema = Schema.Struct({
  span_id: Schema.optionalKey(lenient(spanIdSchema)),
  start_timestamp: Schema.optionalKey(lenient(Schema.Finite)),
  timestamp: Schema.optionalKey(lenient(Schema.Finite)),
  parent_span_id: Schema.optionalKey(lenient(spanIdSchema)),
  op: Schema.optionalKey(lenient(nonEmptyStringSchema)),
  description: Schema.optionalKey(lenient(nonEmptyStringSchema)),
  data: Schema.optionalKey(lenient(Schema.Record(Schema.String, Schema.Unknown))),
  hash: Schema.optionalKey(lenient(nonEmptyStringSchema)),
})

const rawSdkSchema = Schema.Struct({
  sdk: Schema.Struct({ name: nonEmptyStringSchema }),
})

const rawFcpSchema = Schema.Struct({
  measurements: Schema.Struct({
    fcp: Schema.Struct({ value: Schema.Finite }),
  }),
})

const decodeRawSpan = Schema.decodeUnknownOption(rawSpanSchema)
const decodeSpanId = Schema.decodeUnknownOption(spanIdSchema)
const decodeRawSdk = Schema.decodeUnknownOption(rawSdkSchema)
const decodeRawFcp = Schema.decodeUnknownOption(rawFcpSchema)

const isBrowserTransaction = (
  event: Event,
  raw: RawEvent,
  traceOp: Option.Option<string>,
): boolean => {
  if (Option.exists(traceOp, (op) => BROWSER_TRACE_OPS.has(op))) return true
  const sdkName = Option.getOrUndefined(Option.map(decodeRawSdk(raw), ({ sdk }) => sdk.name))
  if (sdkName !== undefined && BROWSER_SDK_PREFIXES.some((prefix) => sdkName.startsWith(prefix))) {
    return true
  }
  return event.platform === "javascript"
}

const fcpMsOf = (event: Event, raw: RawEvent): Option.Option<number> => {
  if (event.measurements?.fcp !== undefined) return Option.some(event.measurements.fcp)
  return Option.map(decodeRawFcp(raw), ({ measurements }) => measurements.fcp.value)
}

const decodeRawSpanItem = (
  item: unknown,
  normalizedTimes: ReadonlyMap<string, readonly [start: number, end: number]>,
): RawSpan | undefined => {
  const parsed = decodeRawSpan(item)
  if (Option.isNone(parsed)) return undefined
  const spanId = parsed.value.span_id
  if (spanId === undefined) return undefined
  const normalized = normalizedTimes.get(spanId)
  const start = normalized?.[0] ?? parsed.value.start_timestamp
  const end = normalized?.[1] ?? parsed.value.timestamp
  if (start === undefined || end === undefined) return undefined
  const rawParent = parsed.value.parent_span_id
  const parentSpanId =
    rawParent !== undefined && rawParent !== spanId ? Option.some(rawParent) : Option.none()
  const op = parsed.value.op ?? ""
  const description = parsed.value.description ?? ""
  const data = parsed.value.data ?? {}
  const hash = parsed.value.hash ?? computeSpanHash(op, description, data)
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
  const rootSpanId = Option.flatMap(Option.fromUndefinedOr(trace?.span_id), decodeSpanId)
  const transactionStart = event.start_timestamp ?? event.timestamp
  const transactionEnd = Math.max(transactionStart, event.timestamp)
  const transactionName = event.transaction ?? ""
  const transactionOp = Option.fromUndefinedOr(trace?.op)
  const rootSpan: Option.Option<RawSpan> = Option.isSome(rootSpanId)
    ? Option.some({
        spanId: rootSpanId.value,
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
    const span = decodeRawSpanItem(item, normalizedTimes)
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
