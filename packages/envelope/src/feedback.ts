import {
  EventIdSchema,
  MAX_EMAIL_LENGTH,
  MAX_ENVIRONMENT_LENGTH,
  MAX_FUTURE_SECONDS,
  MAX_RELEASE_VERSION_LENGTH,
  TimestampSchema,
  type EventId,
} from "@watchpost/events"
import { Clock, Effect, Option, Schema, SchemaGetter } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import {
  decodeNormalizedCompactText,
  decodeUtf8,
  optionalTrimmed,
  parseJsonObject,
} from "./field.ts"
import type { Envelope } from "./parse.ts"

export const MAX_FEEDBACK_MESSAGE_LENGTH = 4096
export const MAX_FEEDBACK_NAME_LENGTH = 128
export const MAX_FEEDBACK_URL_LENGTH = 2048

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

const TimestampInputSchema = Schema.Union([
  Schema.Finite,
  Schema.String.pipe(
    Schema.decodeTo(Schema.Finite, {
      decode: SchemaGetter.transform((value: string) => Date.parse(value) / 1000),
      encode: SchemaGetter.transform((value: number) => String(value)),
    }),
    Schema.check(Schema.makeFilter((value: number) => Number.isFinite(value))),
  ),
])
const decodeTimestampInput = Schema.decodeUnknownOption(TimestampInputSchema)

const NonEmptyMessageSchema = Schema.Trim.pipe(Schema.check(Schema.isMinLength(1)))
const BoundedMessageSchema = NonEmptyMessageSchema.pipe(
  Schema.check(Schema.isMaxLength(MAX_FEEDBACK_MESSAGE_LENGTH)),
)
const decodeNonEmptyMessage = Schema.decodeUnknownOption(NonEmptyMessageSchema)
const decodeBoundedMessage = Schema.decodeUnknownOption(BoundedMessageSchema)

const FeedbackContextSchema = Schema.Struct({
  message: Schema.optionalKey(Schema.Unknown),
  associated_event_id: Schema.optionalKey(Schema.Unknown),
  name: Schema.optionalKey(Schema.Unknown),
  contact_email: Schema.optionalKey(Schema.Unknown),
  url: Schema.optionalKey(Schema.Unknown),
})
const FeedbackBodyContextsSchema = Schema.Struct({
  contexts: Schema.Struct({ feedback: FeedbackContextSchema }),
})
const FeedbackUserSchema = Schema.Struct({
  name: Schema.optionalKey(Schema.Unknown),
  username: Schema.optionalKey(Schema.Unknown),
  email: Schema.optionalKey(Schema.Unknown),
})
const FeedbackRequestSchema = Schema.Struct({
  url: Schema.optionalKey(Schema.Unknown),
})
const decodeFeedbackContexts = Schema.decodeUnknownOption(FeedbackBodyContextsSchema)
const decodeFeedbackUser = Schema.decodeUnknownOption(FeedbackUserSchema)
const decodeFeedbackRequest = Schema.decodeUnknownOption(FeedbackRequestSchema)

const normalizeEventId = (value: unknown): Option.Option<EventId> =>
  Option.flatMap(decodeNormalizedCompactText(value), decodeEventIdOption)

const parseTimestamp = (value: unknown, nowSeconds: number): number => {
  const decoded = Option.flatMap(decodeTimestampInput(value), decodeTimestampOption)
  if (Option.isNone(decoded)) return nowSeconds
  return Math.min(decoded.value, nowSeconds + MAX_FUTURE_SECONDS)
}

const validateMessage = (raw: unknown): Effect.Effect<string, UnreadableFeedback> => {
  const nonEmpty = decodeNonEmptyMessage(raw)
  if (Option.isNone(nonEmpty)) {
    return Effect.fail(new UnreadableFeedback({ reason: "EmptyMessage" }))
  }
  const bounded = decodeBoundedMessage(nonEmpty.value)
  if (Option.isNone(bounded)) {
    return Effect.fail(new UnreadableFeedback({ reason: "MessageTooLarge" }))
  }
  return Effect.succeed(bounded.value)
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
    name: optionalTrimmed(body.name, MAX_FEEDBACK_NAME_LENGTH),
    email: optionalTrimmed(body.email, MAX_EMAIL_LENGTH),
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
  const contexts = decodeFeedbackContexts(body)
  if (Option.isNone(contexts)) {
    return yield* new UnreadableFeedback({ reason: "MalformedPayload" })
  }
  const feedback = contexts.value.contexts.feedback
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
    const random = yield* SecureRandom.SecureRandom
    const bytes = yield* random.randomBytes(16)
    const generated = Hex.encode(bytes)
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

  const user = Option.getOrUndefined(decodeFeedbackUser(body.user))
  const request = Option.getOrUndefined(decodeFeedbackRequest(body.request))

  const name = Option.orElse(optionalTrimmed(feedback.name, MAX_FEEDBACK_NAME_LENGTH), () =>
    Option.orElse(optionalTrimmed(user?.name, MAX_FEEDBACK_NAME_LENGTH), () =>
      optionalTrimmed(user?.username, MAX_FEEDBACK_NAME_LENGTH),
    ),
  )
  const email = Option.orElse(optionalTrimmed(feedback.contact_email, MAX_EMAIL_LENGTH), () =>
    optionalTrimmed(user?.email, MAX_EMAIL_LENGTH),
  )
  const url = Option.orElse(optionalTrimmed(feedback.url, MAX_FEEDBACK_URL_LENGTH), () =>
    optionalTrimmed(request?.url, MAX_FEEDBACK_URL_LENGTH),
  )

  return {
    source: "feedback" as const,
    event_id: eventId,
    associated_event_id: associatedEventId,
    name,
    email,
    message,
    url,
    environment: optionalTrimmed(body.environment, MAX_ENVIRONMENT_LENGTH),
    release: optionalTrimmed(body.release, MAX_RELEASE_VERSION_LENGTH),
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

  const nowSeconds = (yield* Clock.currentTimeMillis) / 1000
  const decoded =
    item.header.type === "feedback"
      ? yield* decodeFeedbackPayload(envelope, body.value, nowSeconds)
      : yield* decodeUserReportPayload(envelope, body.value, nowSeconds)
  return Option.some(decoded)
})
