import type { Event } from "@watchpost/interfaces";
import { DateTime, Effect, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { decodePayload, PayloadErrorSchema } from "./payload.ts";
import type { Envelope } from "../envelope/envelope.ts";

const eventItemType = "event";

export class UnreadableEvent extends Schema.TaggedError<
  UnreadableEvent,
  { readonly brand: unique symbol }
>()("UnreadableEvent", {
  reason: PayloadErrorSchema,
}) {}

export const decodeEvent = Effect.fn("envelope.decodeEvent")(function* (
  envelope: Envelope,
): Effect.fn.Return<Option.Option<Event>, UnreadableEvent, SecureRandom.SecureRandom> {
  const item = envelope.items.find((candidate) => candidate.header.type === eventItemType);
  if (item === undefined) return Option.none();

  const fields = yield* Effect.fromResult(decodePayload(item.payload)).pipe(
    Effect.mapError((reason) => new UnreadableEvent({ reason })),
  );
  const eventId =
    fields.event_id ??
    envelope.header.event_id ??
    (yield* (yield* SecureRandom.SecureRandom).uuidV4()).replaceAll("-", "");
  const timestamp = fields.timestamp ?? DateTime.toEpochMillis(yield* DateTime.now) / 1000;

  return Option.some({ ...fields, event_id: eventId, timestamp });
});
