import { Array, Option, Predicate, Result, Schema, Struct } from "effect"

import { MAX_FUTURE_SECONDS } from "../fields.ts"
import {
  RAW_EVENT_VERSION,
  SpanIdSchema,
  TimestampSchema,
  TraceIdSchema,
  type TraceContext,
  type Event,
  type ExceptionValue,
  type ProjectEvent,
  type RawEvent,
  type Span,
} from "../model.ts"
import { inferClientContext, type RequestMetadata } from "./client-context.ts"
import { applyClockDrift } from "./clock-drift.ts"
import { normalizeFrames } from "./frames.ts"
import { normalizeMessage } from "./message.ts"
import { scrubEvent } from "./scrub/scrub.ts"
import { cleanNonEmpty } from "./text.ts"
import { trimRaw } from "./trim.ts"

export type IngressContext = {
  readonly drift: number
  readonly request: RequestMetadata
}

export type NormalizeOptions = {
  readonly now: number
  readonly projectRoot: Option.Option<string>
  readonly ingress: Option.Option<IngressContext>
}

const MAX_EXCEPTION_VALUES = 10
const MAX_EXCEPTION_VALUE_LENGTH = 8192
const MAX_SPANS = 1000

const CANONICAL_KEYS = [
  "type",
  "event_id",
  "timestamp",
  "level",
  "platform",
  "environment",
  "release",
  "message",
  "exception",
  "transaction",
  "start_timestamp",
] as const

const clampTimestamp = (value: number, now: number): number =>
  value > now + MAX_FUTURE_SECONDS ? now : value

const isTraceId = Schema.is(TraceIdSchema)
const isSpanId = Schema.is(SpanIdSchema)
const isTimestamp = Schema.is(TimestampSchema)

const normalizeTrace = (source: TraceContext): TraceContext => {
  const trace: Struct.Mutable<TraceContext> = Struct.pick(source, ["span_id"])
  const traceId = source.trace_id?.toLowerCase()
  const parentId = source.parent_span_id?.toLowerCase()
  if (isTraceId(traceId)) trace.trace_id = traceId
  if (isSpanId(parentId)) trace.parent_span_id = parentId
  for (const key of ["op", "status"] as const) {
    const text = cleanNonEmpty(source[key])
    if (Option.isSome(text)) trace[key] = text.value
  }
  return trace
}

const normalizeSpan = (span: Span, now: number): Result.Result<Span, void> => {
  const spanId = span.span_id.toLowerCase()
  if (!isSpanId(spanId)) return Result.failVoid
  const start = clampTimestamp(span.start_timestamp, now)
  const end = clampTimestamp(span.timestamp, now)
  if (!isTimestamp(start) || !isTimestamp(end)) return Result.failVoid
  const normalized: Struct.Mutable<Span> = {
    ...normalizeTrace(span),
    span_id: spanId,
    start_timestamp: start,
    timestamp: Math.max(start, end),
  }
  const description = cleanNonEmpty(span.description)
  if (Option.isSome(description)) normalized.description = description.value
  if (span.tags !== undefined) normalized.tags = span.tags
  return Result.succeed(normalized)
}

const normalizeExceptionValue = (
  entry: ExceptionValue,
  projectRoot: Option.Option<string>,
): ExceptionValue => {
  const frames = entry.stacktrace ? normalizeFrames(entry.stacktrace.frames, projectRoot) : []
  const rawFrames = entry.raw_stacktrace
    ? normalizeFrames(entry.raw_stacktrace.frames, projectRoot)
    : []
  const normalized: Struct.Mutable<ExceptionValue> = Struct.pick(entry, ["type", "mechanism"])
  const value = cleanNonEmpty(entry.value, MAX_EXCEPTION_VALUE_LENGTH)
  if (Option.isSome(value)) normalized.value = value.value
  if (frames.length > 0) normalized.stacktrace = { frames }
  if (rawFrames.length > 0) normalized.raw_stacktrace = { frames: rawFrames }
  return normalized
}

const mergeContexts = (raw: RawEvent, event: Event): RawEvent["contexts"] => {
  const existing = Predicate.isObject(raw.contexts) ? raw.contexts : {}
  const trace = event.contexts?.trace
  if (trace !== undefined) return { ...existing, trace }
  const { trace: _dropped, ...rest } = existing
  return Object.keys(rest).length === 0 ? undefined : rest
}

const patchRaw = (raw: RawEvent, event: Event): RawEvent => {
  const patched: Record<string, unknown> = {
    ...Struct.omit(raw, [...CANONICAL_KEYS, "contexts"]),
    ...Struct.pick(event, CANONICAL_KEYS),
    version: RAW_EVENT_VERSION,
  }
  const contexts = mergeContexts(raw, event)
  if (contexts !== undefined) patched.contexts = contexts
  return patched
}

export const normalize = (input: ProjectEvent, options: NormalizeOptions): ProjectEvent => {
  const preprocessed = Option.match(options.ingress, {
    onNone: () => ({ event: input.event, raw: input.raw }),
    onSome: ({ drift, request }) => {
      const drifted = applyClockDrift(input.event, input.raw, drift)
      return inferClientContext(drifted.event, drifted.raw, request)
    },
  })
  const source = preprocessed.event
  const event: Struct.Mutable<Event> = {
    ...Struct.pick(source, ["type", "event_id", "measurements", "user", "fingerprint", "level"]),
    timestamp: clampTimestamp(source.timestamp, options.now),
  }
  if (source.start_timestamp !== undefined) {
    event.start_timestamp = clampTimestamp(source.start_timestamp, options.now)
    event.timestamp = Math.max(event.start_timestamp, event.timestamp)
  }
  if (source.spans !== undefined) {
    event.spans = Array.filterMap(source.spans.slice(0, MAX_SPANS), (span) =>
      normalizeSpan(span, options.now),
    )
  }
  if (source.contexts?.trace !== undefined) {
    event.contexts = { trace: normalizeTrace(source.contexts.trace) }
  }
  for (const key of ["transaction", "environment", "release"] as const) {
    const text = cleanNonEmpty(source[key])
    if (Option.isSome(text)) event[key] = text.value
  }
  const platform = cleanNonEmpty(source.platform)
  if (Option.isSome(platform)) event.platform = platform.value.toLowerCase()
  if (source.message !== undefined) {
    const message = normalizeMessage(source.message)
    if (Option.isSome(message)) event.message = message.value
  }
  const exceptions = source.exception?.values
  if (exceptions !== undefined && exceptions.length > 0) {
    const values = exceptions
      .slice(-MAX_EXCEPTION_VALUES)
      .map((entry) => normalizeExceptionValue(entry, options.projectRoot))
    event.exception = { values }
  }
  const raw = patchRaw(preprocessed.raw, event)
  return { project_id: input.project_id, event, raw: scrubEvent(trimRaw(raw)) }
}
