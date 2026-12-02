import { Effect, Result, Schema } from "effect";
import type { HttpServerError, HttpServerRequest } from "effect/http";
import { parseEnvelope, type Envelope, type ParseErrorCode } from "@watchpost/envelope";

const parseErrorDetail = {
  EnvelopeHeaderMissingNewline: "Envelope 头部缺少换行",
  EnvelopeHeaderNotUtf8: "Envelope 头部不是合法 UTF-8",
  EnvelopeHeaderNotJsonObject: "Envelope 头部不是 JSON 对象",
  ItemHeaderMissingNewline: "item 头部缺少换行",
  ItemHeaderNotUtf8: "item 头部不是合法 UTF-8",
  ItemHeaderNotJsonObject: "item 头部不是 JSON 对象",
  ItemHeaderInvalid: "item 头部缺少 type 或字段非法",
  ItemLengthOverflow: "item 长度超出剩余字节",
  ItemPayloadMissingNewline: "item 载荷后不是换行",
} satisfies Record<ParseErrorCode, string>;

export class RequestBodyTooLarge extends Schema.TaggedError<
  RequestBodyTooLarge,
  { readonly brand: unique symbol }
>()(
  "RequestBodyTooLarge",
  {
    detail: Schema.String,
  },
  { httpApiStatus: 413 },
) {}

export class RequestBodyUnreadable extends Schema.TaggedError<
  RequestBodyUnreadable,
  { readonly brand: unique symbol }
>()(
  "RequestBodyUnreadable",
  {
    detail: Schema.String,
  },
  { httpApiStatus: 400 },
) {}

export class InvalidEnvelope extends Schema.TaggedError<
  InvalidEnvelope,
  { readonly brand: unique symbol }
>()(
  "InvalidEnvelope",
  {
    detail: Schema.String,
  },
  { httpApiStatus: 400 },
) {}

const readFailure = (error: HttpServerError.HttpServerError) => {
  const reason = error.reason;
  if (reason._tag !== "RequestParseError") return undefined;

  return reason.reason === "BodyTooLarge"
    ? new RequestBodyTooLarge({ detail: "请求体超过上限" })
    : new RequestBodyUnreadable({ detail: "请求体无法解析" });
};

export const readEnvelopeBody = Effect.fn("relay.readEnvelopeBody")(function* (
  request: HttpServerRequest.HttpServerRequest,
): Effect.fn.Return<Envelope, RequestBodyTooLarge | RequestBodyUnreadable | InvalidEnvelope> {
  const bytes = yield* request.arrayBuffer.pipe(
    Effect.catchTag("HttpServerError", (error) => {
      const failure = readFailure(error);
      return failure === undefined ? Effect.die(error) : Effect.fail(failure);
    }),
  );

  const parsed = parseEnvelope(new Uint8Array(bytes));
  if (Result.isSuccess(parsed)) return parsed.success;

  yield* Effect.logInfo("Envelope 解析失败", parsed.failure);
  return yield* new InvalidEnvelope({ detail: parseErrorDetail[parsed.failure.code] });
});
