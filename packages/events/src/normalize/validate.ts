import { SPAN_ID_PATTERN, TRACE_ID_PATTERN, type Event } from "@watchpost/events/interfaces"
import { Result } from "effect"

const MAX_PAST_SECONDS = 90 * 24 * 60 * 60

export type EventValidationErrorCode = "EventTooOld" | "InvalidTransactionTraceContext"

const isValidHex = (value: string | undefined, pattern: RegExp): boolean =>
  value !== undefined && pattern.test(value.toLowerCase())

export const validateEvent = (
  event: Event,
  now: number,
  drift = 0,
): Result.Result<void, EventValidationErrorCode> => {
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
    const trace = event.contexts?.trace
    if (
      !isValidHex(trace?.trace_id, TRACE_ID_PATTERN) ||
      !isValidHex(trace?.span_id, SPAN_ID_PATTERN)
    ) {
      return Result.fail("InvalidTransactionTraceContext")
    }
  }

  return Result.succeed(undefined)
}
