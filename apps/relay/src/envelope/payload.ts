import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import type { InvalidError } from "@watchpost/failure"

import {
  decodeEvent,
  type DecodedEvent,
  type Envelope,
  type PayloadErrorCode,
} from "@watchpost/envelope"
import { Effect, Option } from "effect"
import type { SecureRandom } from "effect/crypto"

const PAYLOAD_ERROR_DETAIL = {
  MalformedPayload: "事件载荷无法解析",
  UnsupportedType: "不支持的事件类型",
  InvalidEventId: "事件 ID 必须为 32 位小写十六进制字符串",
} satisfies Record<PayloadErrorCode, string>

const MAX_EVENT_BYTES = 1_048_576

const withinLimit = (payload: DecodedEvent): boolean =>
  Buffer.byteLength(JSON.stringify(payload.raw), "utf8") <= MAX_EVENT_BYTES

export const readEvent = (
  envelope: Envelope,
): Effect.Effect<
  Option.Option<DecodedEvent>,
  InvalidPayload | InvalidError | PayloadTooLarge,
  SecureRandom.SecureRandom
> =>
  decodeEvent(envelope).pipe(
    Effect.mapError(
      (error) =>
        new InvalidPayload({
          detail: PAYLOAD_ERROR_DETAIL[error.reason],
          reason: error.reason,
        }),
    ),
    Effect.flatMap((decoded) =>
      Option.match(decoded, {
        onNone: () => Effect.succeed(Option.none<DecodedEvent>()),
        onSome: (payload) =>
          withinLimit(payload)
            ? Effect.succeedSome(payload)
            : Effect.fail(
                new PayloadTooLarge({
                  detail: "事件体积超出上限",
                  limit: MAX_EVENT_BYTES,
                }),
              ),
      }),
    ),
  )
