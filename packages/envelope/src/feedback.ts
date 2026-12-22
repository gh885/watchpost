import { EventIdSchema, TimestampSchema, type EventId } from "@watchpost/events/interfaces"
import { DateTime, Effect, Option, Predicate, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import { decodeUtf8, parseJsonObject } from "./field.ts"
import type { Envelope } from "./parse.ts"

const FEEDBACK_MESSAGE_MAX_LENGTH = 4096
const FEEDBACK_NAME_MAX_LENGTH = 128
const FEEDBACK_EMAIL_MAX_LENGTH = 254
const FEEDBACK_URL_MAX_LENGTH = 2048
const FEEDBACK_ENV_MAX_LENGTH = 64
const FEEDBACK_RELEASE_MAX_LENGTH = 250
const FUTURE_CLAMP_SECONDS = 60

export const FeedbackErrorSchema = Schema.Literals([
  "MalformedPayload",
  "InvalidEventId",
  "EmptyMessage",
  "MessageTooLarge",
])
export type FeedbackErrorCode = typeof FeedbackErrorSchema.Type

export class UnreadableFeedback extends Schema.TaggedError<
  UnreadableFeedback,
  { readonly brand: unique symbol }
>()("UnreadableFeedback", {
  reason: FeedbackErrorSchema,
}) {}

export type DecodedFeedback = {
  readonly source: "feedback" | "user_report"
  readonly event_id: EventId
  readonly associated_event_id: Option.Option<EventId>
  readonly name: Option.Option<string>
  readonly email: Option.Option<string>
  readonly message: string
  readonly url: Option.Option<string>
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly timestamp: number
}

const decodeEventIdOption = Schema.decodeUnknownOption(EventIdSchema)
const decodeTimestampOption = Schema.decodeUnknownOption(TimestampSchema)

const normalizeEventId = (value: unknown): Option.Option<EventId> => {
  if (typeof value !== "string") return Option.none()
  const compact = value.trim().replaceAll("-", "").toLowerCase()
  return decodeEventIdOption(compact)
}

const optionalTrimmed = (value: unknown, maxLength: number): Option.Option<string> => {
  if (typeof value !== "string") return Option.none()
  const trimmed = value.trim()
  if (trimmed.length === 0) return Option.none()
  return Option.some(trimmed.slice(0, maxLength))
}

const parseTimestamp = (value: unknown, nowSeconds: number): number => {
  let candidate: number | undefined
  if (typeof value === "number" && Number.isFinite(value)) {
    candidate = value
  } else if (typeof value === "string") {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) candidate = parsed / 1000
  }
  const decoded = candidate === undefined ? Option.none() : decodeTimestampOption(candidate)
  if (Option.isNone(decoded)) return nowSeconds
  return Math.min(decoded.value, nowSeconds + FUTURE_CLAMP_SECONDS)
}

const validateMessage = (raw: unknown): Effect.Effect<string, UnreadableFeedback> => {
  if (typeof raw !== "string")
    return Effect.fail(new UnreadableFeedback({ reason: "EmptyMessage" }))
  const trimmed = raw.trim()
  if (trimmed.length === 0) return Effect.fail(new UnreadableFeedback({ reason: "EmptyMessage" }))
  if (trimmed.length > FEEDBACK_MESSAGE_MAX_LENGTH) {
    return Effect.fail(new UnreadableFeedback({ reason: "MessageTooLarge" }))
  }
  return Effect.succeed(trimmed)
}

const decodeUserReportPayload = Effect.fnUntraced(function* (
  envelope: Envelope,
  body: Record<string, unknown>,
  nowSeconds: number,
) {
  const rawEventId = body.event_id ?? envelope.header.event_id
  const eventId = normalizeEventId(rawEventId)
  if (Option.isNone(eventId)) {
    return yield* new UnreadableFeedback({ reason: "InvalidEventId" })
  }
  const message = yield* validateMessage(body.comments)
  return {
    source: "user_report" as const,
    event_id: eventId.value,
    associated_event_id: Option.some(eventId.value),
    name: optionalTrimmed(body.name, FEEDBACK_NAME_MAX_LENGTH),
    email: optionalTrimmed(body.email, FEEDBACK_EMAIL_MAX_LENGTH),
    message,
    url: Option.none<string>(),
    environment: Option.none<string>(),
    release: Option.none<string>(),
    timestamp: nowSeconds,
  } satisfies DecodedFeedback
})

const decodeFeedbackPayload = Effect.fnUntraced(function* (
  envelope: Envelope,
  body: Record<string, unknown>,
  nowSeconds: number,
) {
  const contexts = Predicate.isObject(body.contexts) ? body.contexts : undefined
  const feedback =
    contexts !== undefined && Predicate.isObject(contexts.feedback) ? contexts.feedback : undefined
  if (feedback === undefined) {
    return yield* new UnreadableFeedback({ reason: "MalformedPayload" })
  }
  const message = yield* validateMessage(feedback.message)

  let eventId: EventId
  if (body.event_id !== undefined) {
    const parsed = normalizeEventId(body.event_id)
    if (Option.isNone(parsed)) return yield* new UnreadableFeedback({ reason: "InvalidEventId" })
    eventId = parsed.value
  } else if (envelope.header.event_id !== undefined) {
    const parsed = normalizeEventId(envelope.header.event_id)
    if (Option.isNone(parsed)) return yield* new UnreadableFeedback({ reason: "InvalidEventId" })
    eventId = parsed.value
  } else {
    const generated = Hex.encode(yield* (yield* SecureRandom.SecureRandom).randomBytes(16))
    const parsed = decodeEventIdOption(generated)
    if (Option.isNone(parsed)) return yield* new UnreadableFeedback({ reason: "InvalidEventId" })
    eventId = parsed.value
  }

  let associatedEventId = Option.none<EventId>()
  if (
    feedback.associated_event_id !== undefined &&
    feedback.associated_event_id !== null &&
    feedback.associated_event_id !== ""
  ) {
    const parsed = normalizeEventId(feedback.associated_event_id)
    if (Option.isNone(parsed)) return yield* new UnreadableFeedback({ reason: "InvalidEventId" })
    associatedEventId = Option.some(parsed.value)
  }

  const user = Predicate.isObject(body.user) ? body.user : undefined
  const request = Predicate.isObject(body.request) ? body.request : undefined

  const name = Option.orElse(optionalTrimmed(feedback.name, FEEDBACK_NAME_MAX_LENGTH), () =>
    Option.orElse(optionalTrimmed(user?.name, FEEDBACK_NAME_MAX_LENGTH), () =>
      optionalTrimmed(user?.username, FEEDBACK_NAME_MAX_LENGTH),
    ),
  )
  const email = Option.orElse(
    optionalTrimmed(feedback.contact_email, FEEDBACK_EMAIL_MAX_LENGTH),
    () => optionalTrimmed(user?.email, FEEDBACK_EMAIL_MAX_LENGTH),
  )
  const url = Option.orElse(optionalTrimmed(feedback.url, FEEDBACK_URL_MAX_LENGTH), () =>
    optionalTrimmed(request?.url, FEEDBACK_URL_MAX_LENGTH),
  )

  return {
    source: "feedback" as const,
    event_id: eventId,
    associated_event_id: associatedEventId,
    name,
    email,
    message,
    url,
    environment: optionalTrimmed(body.environment, FEEDBACK_ENV_MAX_LENGTH),
    release: optionalTrimmed(body.release, FEEDBACK_RELEASE_MAX_LENGTH),
    timestamp: parseTimestamp(body.timestamp, nowSeconds),
  } satisfies DecodedFeedback
})

export const decodeFeedback = Effect.fn("envelope.decodeFeedback")(function* (
  envelope: Envelope,
): Effect.fn.Return<Option.Option<DecodedFeedback>, UnreadableFeedback, SecureRandom.SecureRandom> {
  const item =
    envelope.items.find((candidate) => candidate.header.type === "feedback") ??
    envelope.items.find((candidate) => candidate.header.type === "user_report")
  if (item === undefined) return Option.none()

  const body = Option.flatMap(decodeUtf8(item.payload), parseJsonObject)
  if (Option.isNone(body)) {
    return yield* new UnreadableFeedback({ reason: "MalformedPayload" })
  }

  const nowSeconds = DateTime.toEpochMillis(yield* DateTime.now) / 1000
  const decoded =
    item.header.type === "feedback"
      ? yield* decodeFeedbackPayload(envelope, body.value, nowSeconds)
      : yield* decodeUserReportPayload(envelope, body.value, nowSeconds)
  return Option.some(decoded)
})
