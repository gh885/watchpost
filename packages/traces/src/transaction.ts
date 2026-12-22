import { eventColumns } from "@watchpost/events"
import type { Event, RawEvent } from "@watchpost/events/interfaces"
import { InvalidError } from "@watchpost/failure"
import { Effect, Option, Schema } from "effect"

import { SpanIdSchema, TraceIdSchema, type TraceId, type TraceSpan } from "./model.ts"

const decodeTraceId = Schema.decodeUnknownOption(TraceIdSchema)
const decodeSpanId = Schema.decodeUnknownOption(SpanIdSchema)

type ExtractedSpan = Omit<TraceSpan, "project_id">

const spanIdOf = (value: string | undefined): Option.Option<TraceSpan["span_id"]> =>
  Option.flatMap(
    Option.map(Option.fromUndefinedOr(value), (id) => id.toLowerCase()),
    decodeSpanId,
  )

const traceIdOf = (value: string | undefined): Option.Option<TraceId> =>
  Option.flatMap(
    Option.map(Option.fromUndefinedOr(value), (id) => id.toLowerCase()),
    decodeTraceId,
  )

export const spansFromTransaction = Effect.fnUntraced(function* (event: Event, raw: RawEvent) {
  const trace = event.contexts?.trace
  const traceId = traceIdOf(trace?.trace_id)
  const rootSpanId = spanIdOf(trace?.span_id)
  if (Option.isNone(traceId)) {
    return yield* new InvalidError({ detail: "事务缺少有效的 trace_id" })
  }
  if (Option.isNone(rootSpanId)) {
    return yield* new InvalidError({ detail: "事务缺少有效的根 span_id" })
  }
  const rootParentSpanId = Option.filter(
    spanIdOf(trace?.parent_span_id),
    (parentId) => parentId !== rootSpanId.value,
  )
  const rootStart = event.start_timestamp ?? event.timestamp
  const rootEnd = Math.max(rootStart, event.timestamp)
  const release = Option.fromUndefinedOr(event.release)
  const environment = Option.fromUndefinedOr(event.environment)
  const measurements = Option.getOrElse(Option.fromUndefinedOr(event.measurements), () => ({}))
  const columns = eventColumns(raw)
  const root: ExtractedSpan = {
    span_id: rootSpanId.value,
    parent_span_id: rootParentSpanId,
    transaction_event_id: event.event_id,
    is_transaction: true,
    op: Option.fromUndefinedOr(trace?.op),
    description: Option.fromUndefinedOr(event.transaction),
    start_timestamp: rootStart,
    end_timestamp: rootEnd,
    status: Option.fromUndefinedOr(trace?.status),
    tags: columns.tags,
    measurements,
    release,
    environment,
  }
  const seen = new Set<string>([root.span_id])
  const children: ExtractedSpan[] = []
  for (const span of event.spans ?? []) {
    const spanId = spanIdOf(span.span_id)
    if (Option.isNone(spanId) || seen.has(spanId.value)) continue
    const parentSpanId = spanIdOf(span.parent_span_id)
    if (Option.isSome(parentSpanId) && parentSpanId.value === spanId.value) continue
    seen.add(spanId.value)
    const start = span.start_timestamp
    const end = Math.max(start, span.timestamp)
    children.push({
      span_id: spanId.value,
      parent_span_id: parentSpanId,
      transaction_event_id: event.event_id,
      is_transaction: false,
      op: Option.fromUndefinedOr(span.op),
      description: Option.fromUndefinedOr(span.description),
      start_timestamp: start,
      end_timestamp: end,
      status: Option.fromUndefinedOr(span.status),
      tags: Option.getOrElse(Option.fromUndefinedOr(span.tags), () => ({})),
      measurements: {},
      release,
      environment,
    })
  }
  return { traceId: traceId.value, rootUserKey: columns.user, spans: [root, ...children] as const }
})
