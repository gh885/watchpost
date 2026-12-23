import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import { decodeEvent, type Envelope, type PayloadErrorCode } from "@watchpost/envelope"
import { ByteSize, Effect, Option } from "effect"

const PAYLOAD_ERROR_DETAIL = {
  MalformedPayload: "事件载荷无法解析",
  UnsupportedType: "不支持的事件类型",
  InvalidEventId: "事件 ID 必须为 32 位小写十六进制字符串",
} satisfies Record<PayloadErrorCode, string>

export const DEFAULT_MAX_EVENT_BYTES = Number(ByteSize.mebibytes(1))

const withinLimit = (raw: unknown, limit: number) =>
  Buffer.byteLength(JSON.stringify(raw), "utf8") <= limit

export const readEvent = Effect.fnUntraced(function* (
  envelope: Envelope,
  maxEventBytes: number = DEFAULT_MAX_EVENT_BYTES,
) {
  const decoded = yield* decodeEvent(envelope).pipe(
    Effect.mapError(
      ({ reason }) => new InvalidPayload({ detail: PAYLOAD_ERROR_DETAIL[reason], reason }),
    ),
  )
  if (Option.isSome(decoded) && !withinLimit(decoded.value.raw, maxEventBytes)) {
    return yield* new PayloadTooLarge({ detail: "事件体积超出上限", limit: maxEventBytes })
  }
  return decoded
})
