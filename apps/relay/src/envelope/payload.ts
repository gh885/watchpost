import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import { decodeEvent, type Envelope, type PayloadErrorCode } from "@watchpost/envelope"
import {
  computeClockDrift,
  parseEvent,
  type AcceptedEvent,
  type EventValidationErrorCode,
  type RawEvent,
} from "@watchpost/events"
import { ByteSize, Effect, Option, Result } from "effect"

const PAYLOAD_ERROR_DETAIL = {
  MalformedPayload: "事件载荷无法解析",
  UnsupportedType: "不支持的事件类型",
  InvalidEventId: "事件 ID 必须为 32 位小写十六进制字符串",
  EventTooOld: "事件时间戳过早，超出允许接收范围",
  InvalidTransactionTraceContext: "事务事件缺少合法的 trace_id 或 span_id",
} satisfies Record<PayloadErrorCode | EventValidationErrorCode, string>

export const DEFAULT_MAX_EVENT_BYTES = Number(ByteSize.mebibytes(1))

export type RelayAcceptedEvent = AcceptedEvent & {
  readonly raw: RawEvent
  readonly drift: number
}

const withinLimit = (raw: unknown, limit: number) =>
  Buffer.byteLength(JSON.stringify(raw), "utf8") <= limit

export const readEvent = Effect.fnUntraced(function* (
  envelope: Envelope,
  options: {
    readonly maxEventBytes: number
    readonly receivedAt: number
    readonly sentAt: Option.Option<number>
  },
) {
  const drift = computeClockDrift(options.sentAt, options.receivedAt)
  const decoded = yield* decodeEvent(envelope, {
    defaultTimestamp: options.receivedAt - drift,
  }).pipe(
    Effect.mapError(
      ({ reason }) => new InvalidPayload({ detail: PAYLOAD_ERROR_DETAIL[reason], reason }),
    ),
  )
  if (Option.isNone(decoded)) return decoded
  if (!withinLimit(decoded.value.raw, options.maxEventBytes)) {
    return yield* new PayloadTooLarge({ detail: "事件体积超出上限", limit: options.maxEventBytes })
  }
  const parsed = parseEvent(decoded.value.event, options.receivedAt, drift)
  if (Result.isFailure(parsed)) {
    return yield* new InvalidPayload({
      detail: PAYLOAD_ERROR_DETAIL[parsed.failure],
      reason: parsed.failure,
    })
  }
  return Option.some({ ...parsed.success, raw: decoded.value.raw, drift })
})
