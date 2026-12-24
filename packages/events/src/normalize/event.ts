import {
  MAX_FUTURE_SECONDS,
  RAW_EVENT_VERSION,
  SPAN_ID_PATTERN,
  TRACE_ID_PATTERN,
  type Contexts,
  type Event,
  type Exception,
  type ExceptionValue,
  type ProjectEvent,
  type RawEvent,
  type Span,
} from "@watchpost/events/interfaces"
import { Option, Predicate } from "effect"

import { inferClientContext, type RequestMetadata } from "./client-context.ts"
import { applyClockDrift, computeClockDrift } from "./clock-drift.ts"
import { normalizeFrames } from "./frames.ts"
import { normalizeMessage } from "./message.ts"
import { scrubEvent } from "./scrub/scrub.ts"
import { MAX_FIELD_LENGTH, cleanNonEmpty, present } from "./text.ts"
import { trimRaw } from "./trim.ts"

export type IngressContext = {
  readonly sentAt: Option.Option<number>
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

const normalizeHexId = (value: Option.Option<string>, pattern: RegExp): Option.Option<string> =>
  Option.filter(
    Option.map(value, (id) => id.toLowerCase()),
    (id) => pattern.test(id),
  )

const normalizeTraceId = (value: Option.Option<string>): Option.Option<string> =>
  normalizeHexId(value, TRACE_ID_PATTERN)

const normalizeSpanId = (value: Option.Option<string>): Option.Option<string> =>
  normalizeHexId(value, SPAN_ID_PATTERN)

const normalizeContexts = (contexts: Option.Option<Contexts>): Option.Option<Contexts> =>
  Option.flatMap(contexts, (value) =>
    Option.map(Option.fromUndefinedOr(value.trace), (trace) => ({
      trace: {
        ...present("trace_id", normalizeTraceId(Option.fromUndefinedOr(trace.trace_id))),
        ...present("span_id", Option.fromUndefinedOr(trace.span_id)),
        ...present("parent_span_id", normalizeSpanId(Option.fromUndefinedOr(trace.parent_span_id))),
        ...present("op", cleanNonEmpty(Option.fromUndefinedOr(trace.op), MAX_FIELD_LENGTH)),
        ...present("status", cleanNonEmpty(Option.fromUndefinedOr(trace.status), MAX_FIELD_LENGTH)),
      },
    })),
  )

const normalizeSpan = (span: Span, options: NormalizeOptions): Option.Option<Span> =>
  Option.gen(function* () {
    const spanId = yield* normalizeSpanId(Option.some(span.span_id))
    const start = clampTimestamp(span.start_timestamp, options.now)
    const end = Math.max(start, clampTimestamp(span.timestamp, options.now))
    return {
      span_id: spanId,
      ...present("trace_id", normalizeTraceId(Option.fromUndefinedOr(span.trace_id))),
      ...present("parent_span_id", normalizeSpanId(Option.fromUndefinedOr(span.parent_span_id))),
      ...present("op", cleanNonEmpty(Option.fromUndefinedOr(span.op), MAX_FIELD_LENGTH)),
      ...present(
        "description",
        cleanNonEmpty(Option.fromUndefinedOr(span.description), MAX_FIELD_LENGTH),
      ),
      start_timestamp: start,
      timestamp: end,
      ...present("status", cleanNonEmpty(Option.fromUndefinedOr(span.status), MAX_FIELD_LENGTH)),
      ...present("tags", Option.fromUndefinedOr(span.tags)),
    }
  })

const normalizeExceptionValue = (
  entry: ExceptionValue,
  projectRoot: Option.Option<string>,
): ExceptionValue => {
  const frames = entry.stacktrace ? normalizeFrames(entry.stacktrace.frames, projectRoot) : []
  const rawFrames = entry.raw_stacktrace
    ? normalizeFrames(entry.raw_stacktrace.frames, projectRoot)
    : []
  const normalized = {
    ...present("type", Option.fromUndefinedOr(entry.type)),
    ...present("mechanism", Option.fromUndefinedOr(entry.mechanism)),
    ...present(
      "value",
      cleanNonEmpty(Option.fromUndefinedOr(entry.value), MAX_EXCEPTION_VALUE_LENGTH),
    ),
    ...(frames.length === 0 ? {} : { stacktrace: { frames } }),
    ...(rawFrames.length === 0 ? {} : { raw_stacktrace: { frames: rawFrames } }),
  }
  return normalized
}

const normalizeException = (
  exception: Option.Option<Exception>,
  projectRoot: Option.Option<string>,
): Option.Option<Exception> =>
  Option.flatMap(exception, ({ values }) => {
    const normalized = values
      .slice(-MAX_EXCEPTION_VALUES)
      .map((entry) => normalizeExceptionValue(entry, projectRoot))
    return normalized.length === 0 ? Option.none() : Option.some({ values: normalized })
  })

const mergeContexts = (raw: RawEvent, contexts: Option.Option<Contexts>): RawEvent["contexts"] => {
  const existing =
    Predicate.isObject(raw.contexts) && !Array.isArray(raw.contexts) ? { ...raw.contexts } : {}
  const trace = Option.getOrUndefined(Option.map(contexts, (value) => value.trace))
  if (trace !== undefined) return { ...existing, trace }
  const { trace: _dropped, ...rest } = existing
  return Object.keys(rest).length === 0 ? undefined : rest
}

const patchRaw = (raw: RawEvent, event: Event, contexts: Option.Option<Contexts>): RawEvent => {
  const patched: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(raw)) {
    if (!(CANONICAL_KEYS as readonly string[]).includes(key)) patched[key] = value
  }
  for (const key of CANONICAL_KEYS) {
    const value = event[key]
    if (value !== undefined) patched[key] = value
  }
  const merged = mergeContexts(raw, contexts)
  if (merged === undefined) delete patched.contexts
  else patched.contexts = merged
  patched.version = RAW_EVENT_VERSION
  return patched
}

export const normalize = (input: ProjectEvent, options: NormalizeOptions): ProjectEvent => {
  const preprocessed = Option.match(options.ingress, {
    onNone: () => ({ event: input.event, raw: input.raw }),
    onSome: ({ sentAt, request }) => {
      const drift = computeClockDrift(sentAt, options.now)
      const drifted = applyClockDrift(input.event, input.raw, drift)
      return inferClientContext(drifted.event, drifted.raw, request)
    },
  })
  const source = preprocessed.event
  const contexts = normalizeContexts(Option.fromUndefinedOr(source.contexts))
  const startTimestamp = Option.map(Option.fromUndefinedOr(source.start_timestamp), (value) =>
    clampTimestamp(value, options.now),
  )
  const clampedEnd = clampTimestamp(source.timestamp, options.now)
  const timestamp = Option.match(startTimestamp, {
    onNone: () => clampedEnd,
    onSome: (start) => Math.max(start, clampedEnd),
  })
  const spans = Option.map(Option.fromUndefinedOr(source.spans), (entries) =>
    entries.slice(0, MAX_SPANS).flatMap((entry) => Option.toArray(normalizeSpan(entry, options))),
  )
  const event: Event = {
    type: source.type,
    event_id: source.event_id,
    timestamp,
    ...present(
      "transaction",
      cleanNonEmpty(Option.fromUndefinedOr(source.transaction), MAX_FIELD_LENGTH),
    ),
    ...present("start_timestamp", startTimestamp),
    ...present("spans", spans),
    ...present("measurements", Option.fromUndefinedOr(source.measurements)),
    ...present(
      "environment",
      cleanNonEmpty(Option.fromUndefinedOr(source.environment), MAX_FIELD_LENGTH),
    ),
    ...present("release", cleanNonEmpty(Option.fromUndefinedOr(source.release), MAX_FIELD_LENGTH)),
    ...present(
      "platform",
      Option.map(cleanNonEmpty(Option.fromUndefinedOr(source.platform), MAX_FIELD_LENGTH), (text) =>
        text.toLowerCase(),
      ),
    ),
    ...present("message", normalizeMessage(Option.fromUndefinedOr(source.message))),
    ...present(
      "exception",
      normalizeException(Option.fromUndefinedOr(source.exception), options.projectRoot),
    ),
    ...present("contexts", contexts),
    ...present("user", Option.fromUndefinedOr(source.user)),
    ...present("fingerprint", Option.fromUndefinedOr(source.fingerprint)),
    ...present("level", Option.fromUndefinedOr(source.level)),
  }
  return {
    project_id: input.project_id,
    event,
    raw: scrubEvent(trimRaw(patchRaw(preprocessed.raw, event, contexts))),
  }
}
