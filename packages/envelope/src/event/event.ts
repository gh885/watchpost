import { type Event, EventIdSchema, type RawEvent } from "@watchpost/events/interfaces"

import { DateTime, Effect, Option, Schema } from "effect"
import { SecureRandom } from "effect/crypto"
import { decodePayload, PayloadErrorSchema } from "./payload.ts"
import type { Envelope } from "../envelope/envelope.ts"

const EVENT_ITEM_TYPE = "event"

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
  const item = Option.fromUndefinedOr(
    envelope.items.find((candidate) => candidate.header.type === EVENT_ITEM_TYPE),
  )
  if (Option.isNone(item)) return Option.none()

  const fields = yield* Effect.fromResult(decodePayload(item.value.payload)).pipe(
    Effect.mapError((reason) => new UnreadableEvent({ reason })),
  )
  const generated = (yield* (yield* SecureRandom.SecureRandom).uuidV4()).replaceAll("-", "")
  const eventId = yield* Schema.decodeEffect(EventIdSchema)(
    fields.event.event_id ?? envelope.header.event_id ?? generated,
  ).pipe(Effect.mapError(() => new UnreadableEvent({ reason: "InvalidEventId" })))
  const timestamp = fields.event.timestamp ?? DateTime.toEpochMillis(yield* DateTime.now) / 1000

  return Option.some({
    event: { ...fields.event, event_id: eventId, timestamp },
    raw: { ...fields.raw, event_id: eventId, timestamp },
  })
})
