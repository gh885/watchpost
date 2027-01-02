import { type Event, EventIdSchema, type RawEvent } from "@watchpost/events"
import { Clock, Effect, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { Hex } from "effect/encoding"

import type { Envelope } from "./parse.ts"
import { decodePayload, PayloadErrorSchema } from "./payload.ts"

export class UnreadableEvent extends Schema.TaggedError<
  UnreadableEvent,
  { readonly brand: unique symbol }
>()("UnreadableEvent", {
  reason: PayloadErrorSchema,
}) {}

export type DecodedEvent = {
  readonly event: Event
  readonly raw: RawEvent
}

export const decodeEvent = Effect.fn("envelope.decodeEvent")(function* (
  envelope: Envelope,
  options?: { readonly defaultTimestamp?: number },
): Effect.fn.Return<Option.Option<DecodedEvent>, UnreadableEvent, SecureRandom.SecureRandom> {
  const item = envelope.items.find(
    (candidate) => candidate.header.type === "event" || candidate.header.type === "transaction",
  )
  if (item === undefined) return Option.none()

  const fields = yield* Effect.fromResult(
    decodePayload(item.payload, item.header.type === "transaction" ? "transaction" : "error"),
  ).pipe(Effect.mapError((reason) => new UnreadableEvent({ reason })))
  const random = yield* SecureRandom.SecureRandom
  const bytes = yield* random.randomBytes(16)
  const generated = Hex.encode(bytes)
  const eventId = yield* Schema.decodeEffect(EventIdSchema)(
    fields.event.event_id ?? envelope.header.event_id ?? generated,
  ).pipe(Effect.mapError(() => new UnreadableEvent({ reason: "InvalidEventId" })))
  const fallbackTimestamp = options?.defaultTimestamp ?? (yield* Clock.currentTimeMillis) / 1000
  const timestamp = fields.event.timestamp ?? fallbackTimestamp

  return Option.some({
    event: { ...fields.event, event_id: eventId, timestamp },
    raw: { ...fields.raw, event_id: eventId, timestamp },
  })
})
