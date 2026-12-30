import {
  SpanIdSchema,
  TraceIdSchema,
  type Event,
  type SpanId,
  type TraceId,
} from "@watchpost/events/interfaces"
import { Option, Result, Schema } from "effect"

const MAX_PAST_SECONDS = 90 * 24 * 60 * 60

export type EventValidationErrorCode = "EventTooOld" | "InvalidTransactionTraceContext"

export type AcceptedEventTrace = {
  readonly traceId: TraceId
  readonly spanId: SpanId
}

export type AcceptedEvent = {
  readonly event: Event
  readonly transactionTrace: Option.Option<AcceptedEventTrace>
}

const decodeTraceId = Schema.decodeUnknownOption(TraceIdSchema)
const decodeSpanId = Schema.decodeUnknownOption(SpanIdSchema)

const parseTransactionTrace = (event: Event): Option.Option<AcceptedEventTrace> =>
  Option.gen(function* () {
    const traceId = yield* decodeTraceId(event.contexts?.trace?.trace_id?.toLowerCase())
    const spanId = yield* decodeSpanId(event.contexts?.trace?.span_id?.toLowerCase())
    return { traceId, spanId }
  })

export const parseEvent = (
  event: Event,
  now: number,
  drift = 0,
): Result.Result<AcceptedEvent, EventValidationErrorCode> => {
  const timestamp = event.timestamp + drift
  const startTimestamp =
    event.start_timestamp === undefined ? undefined : event.start_timestamp + drift

  if (
    !Number.isFinite(timestamp) ||
    timestamp < 0 ||
    timestamp < now - MAX_PAST_SECONDS ||
    (startTimestamp !== undefined && (!Number.isFinite(startTimestamp) || startTimestamp < 0))
  ) {
    return Result.fail("EventTooOld")
  }

  if (event.type === "transaction") {
    const trace = parseTransactionTrace(event)
    if (Option.isNone(trace)) return Result.fail("InvalidTransactionTraceContext")
    return Result.succeed({ event, transactionTrace: trace })
  }

  return Result.succeed({ event, transactionTrace: Option.none() })
}
