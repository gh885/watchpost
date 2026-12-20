import { type Event, EventIdSchema, type RawEvent } from "@watchpost/events/interfaces"
import { DateTime, Effect, Option, Schema } from "effect"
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
): Effect.fn.Return<Option.Option<DecodedEvent>, UnreadableEvent, SecureRandom.SecureRandom> {
  const item = envelope.items.find(
    (candidate) => candidate.header.type === "event" || candidate.header.type === "transaction",
  )
  if (item === undefined) return Option.none()

  const fields = yield* Effect.fromResult(
    decodePayload(item.payload, item.header.type === "transaction" ? "transaction" : "error"),
  ).pipe(Effect.mapError((reason) => new UnreadableEvent({ reason })))
  const generated = Hex.encode(yield* (yield* SecureRandom.SecureRandom).randomBytes(16))
  const eventId = yield* Schema.decodeEffect(EventIdSchema)(
    fields.event.event_id ?? envelope.header.event_id ?? generated,
  ).pipe(Effect.mapError(() => new UnreadableEvent({ reason: "InvalidEventId" })))
  const timestamp = fields.event.timestamp ?? DateTime.toEpochMillis(yield* DateTime.now) / 1000

  return Option.some({
    event: { ...fields.event, event_id: eventId, timestamp },
    raw: { ...fields.raw, event_id: eventId, timestamp },
  })
})
