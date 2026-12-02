import { Effect, Option, Schema } from "effect";
import type { SecureRandom } from "effect/crypto";
import { decodeEvent, type PayloadErrorCode } from "@watchpost/envelope";
import type { Event } from "@watchpost/interfaces";
import type { Envelope } from "@watchpost/envelope";

const payloadErrorDetail = {
  MalformedPayload: "事件载荷无法解析",
  UnsupportedType: "不支持的事件类型",
} satisfies Record<PayloadErrorCode, string>;

export class UnreadablePayload extends Schema.TaggedError<
  UnreadablePayload,
  { readonly brand: unique symbol }
>()(
  "UnreadablePayload",
  {
    detail: Schema.String,
  },
  { httpApiStatus: 400 },
) {}

export const readEvent = (
  envelope: Envelope,
): Effect.Effect<Option.Option<Event>, UnreadablePayload, SecureRandom.SecureRandom> =>
  decodeEvent(envelope).pipe(
    Effect.mapError((error) => new UnreadablePayload({ detail: payloadErrorDetail[error.reason] })),
  );
