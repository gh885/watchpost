import { InvalidPayload, PayloadTooLarge } from "@watchpost/contract"
import { decodeEvent, type Envelope, type PayloadErrorCode } from "@watchpost/envelope"
import {
  computeClockDrift,
  parseEvent,
  type AcceptedEvent,
  type EventValidationErrorCode,
  type RawEvent,
} from "@watchpost/events"
import { categoryOfEventType, type DataCategory } from "@watchpost/inbox"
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

export type EventRejection = {
  readonly error: InvalidPayload | PayloadTooLarge
  readonly category: DataCategory
}

type ReadEventResult = Result.Result<Option.Option<RelayAcceptedEvent>, EventRejection>

const rejected = (
  error: InvalidPayload | PayloadTooLarge,
  category: DataCategory,
): ReadEventResult => Result.fail({ error, category })
const accepted = (value: Option.Option<RelayAcceptedEvent>): ReadEventResult =>
  Result.succeed(value)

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
  const item = envelope.items.find(
    (candidate) => candidate.header.type === "event" || candidate.header.type === "transaction",
  )
  const headerCategory = categoryOfEventType(item?.header.type ?? "error")
  const decodeResult = yield* Effect.result(decodeEvent(envelope))
  if (Result.isFailure(decodeResult)) {
    const { reason } = decodeResult.failure
    return rejected(
      new InvalidPayload({ detail: PAYLOAD_ERROR_DETAIL[reason], reason }),
      headerCategory,
    )
  }
  const decoded = decodeResult.success
  if (Option.isNone(decoded)) return accepted(Option.none())
  const category = categoryOfEventType(decoded.value.event.type)
  if (!withinLimit(decoded.value.raw, options.maxEventBytes)) {
    return rejected(
      new PayloadTooLarge({ detail: "事件体积超出上限", limit: options.maxEventBytes }),
      category,
    )
  }
  const drift = computeClockDrift(options.sentAt, options.receivedAt)
  const parsed = parseEvent(decoded.value.event, options.receivedAt, drift)
  if (Result.isFailure(parsed)) {
    return rejected(
      new InvalidPayload({
        detail: PAYLOAD_ERROR_DETAIL[parsed.failure],
        reason: parsed.failure,
      }),
      category,
    )
  }
  return accepted(Option.some({ ...parsed.success, raw: decoded.value.raw, drift }))
})
