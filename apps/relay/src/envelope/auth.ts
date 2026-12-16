import { UnsupportedProtocolVersion } from "@watchpost/contract"
import { UnauthenticatedError } from "@watchpost/failure"
import { Effect, Option, Schema } from "effect"
import type { HttpServerRequest } from "effect/http"

const SUPPORTED_PROTOCOL_VERSION = "7"
const AUTH_HEADER_PREFIX = /^Sentry\s+/i

const decodeSentryAuth = Schema.decodeUnknownOption(
  Schema.Struct({
    sentry_key: Schema.String,
    sentry_version: Schema.optionalKey(Schema.String),
    sentry_client: Schema.optionalKey(Schema.String),
    sentry_secret: Schema.optionalKey(Schema.String),
  }),
)

export const readSentryAuth = Effect.fn("relay.readSentryAuth")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const params = new URL(request.url, "http://localhost").searchParams
  const header = request.headers["x-sentry-auth"]
  if (header !== undefined) {
    const parsed = new URLSearchParams(header.replace(AUTH_HEADER_PREFIX, "").replace(/,\s*/g, "&"))
    for (const [name, value] of parsed) params.set(name, value)
  }
  const auth = decodeSentryAuth(Object.fromEntries(params))
  if (Option.isNone(auth)) return yield* new UnauthenticatedError({ detail: "缺少鉴权信息" })
  const version = auth.value.sentry_version
  if (version !== undefined && version !== SUPPORTED_PROTOCOL_VERSION) {
    return yield* new UnsupportedProtocolVersion({ detail: `不支持的协议版本 ${version}`, version })
  }
  return auth.value
})
