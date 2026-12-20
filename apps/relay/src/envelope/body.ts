import { InvalidEnvelope } from "@watchpost/contract"
import { parseEnvelope, type Envelope, type ParseErrorCode } from "@watchpost/envelope"
import { InvalidError, TooLargeError } from "@watchpost/failure"
import { Effect, Result } from "effect"
import type { HttpServerRequest } from "effect/http"

const PARSE_ERROR_DETAIL = {
  EnvelopeHeaderMissingNewline: "Envelope 头部缺少换行",
  EnvelopeHeaderNotUtf8: "Envelope 头部不是合法 UTF-8",
  EnvelopeHeaderNotJsonObject: "Envelope 头部不是 JSON 对象",
  ItemHeaderMissingNewline: "item 头部缺少换行",
  ItemHeaderNotUtf8: "item 头部不是合法 UTF-8",
  ItemHeaderNotJsonObject: "item 头部不是 JSON 对象",
  ItemHeaderInvalid: "item 头部缺少 type 或字段非法",
  ItemLengthOverflow: "item 长度超出剩余字节",
  ItemPayloadMissingNewline: "item 载荷后不是换行",
} satisfies Record<ParseErrorCode, string>

export const readEnvelopeBody = Effect.fn("relay.readEnvelopeBody")(function* (
  request: HttpServerRequest.HttpServerRequest,
): Effect.fn.Return<Envelope, InvalidEnvelope | InvalidError | TooLargeError> {
  const bytes = yield* request.arrayBuffer.pipe(
    Effect.catchReason(
      "HttpServerError",
      "RequestParseError",
      (reason) =>
        Effect.fail(
          reason.reason === "BodyTooLarge"
            ? new TooLargeError({ detail: "请求体超过上限" })
            : new InvalidError({ detail: "请求体无法解析" }),
        ),
      (_reason, error) => Effect.die(error),
    ),
  )

  const parsed = parseEnvelope(new Uint8Array(bytes))
  if (Result.isSuccess(parsed)) return parsed.success

  yield* Effect.logInfo("Envelope 解析失败", parsed.failure)
  return yield* new InvalidEnvelope({
    detail: PARSE_ERROR_DETAIL[parsed.failure.code],
    code: parsed.failure.code,
    offset: parsed.failure.offset,
  })
})
