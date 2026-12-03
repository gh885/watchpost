import { InvalidRequest } from "@watchpost/api"
import { decodeEvent, type PayloadErrorCode } from "@watchpost/envelope"
import type { Event } from "@watchpost/interfaces"
import { Effect, Option } from "effect"
import type { SecureRandom } from "effect/crypto"
import type { Envelope } from "@watchpost/envelope"

const PAYLOAD_ERROR_DETAIL = {
  MalformedPayload: "事件载荷无法解析",
  UnsupportedType: "不支持的事件类型",
  InvalidEventId: "事件 ID 必须为 32 位小写十六进制字符串",
} satisfies Record<PayloadErrorCode, string>

export const readEvent = (
  envelope: Envelope,
): Effect.Effect<Option.Option<Event>, InvalidRequest, SecureRandom.SecureRandom> =>
  decodeEvent(envelope).pipe(
    Effect.mapError(
      (error) =>
        new InvalidRequest({
          detail: PAYLOAD_ERROR_DETAIL[error.reason],
          context: { reason: error.reason },
        }),
    ),
  )
