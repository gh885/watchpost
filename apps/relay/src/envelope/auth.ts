import { UnsupportedProtocolVersion } from "@watchpost/contract"
import { UnauthenticatedError } from "@watchpost/failure"
import { Effect, Option, Schema } from "effect"
import type { HttpServerRequest } from "effect/http"

const SUPPORTED_PROTOCOL_VERSION = "7"
const AUTH_HEADER_PREFIX = /^Sentry\s+/i

const sentryAuthSchema = Schema.Struct({
  sentry_key: Schema.String,
  sentry_version: Schema.optionalKey(Schema.String),
  sentry_client: Schema.optionalKey(Schema.String),
  sentry_secret: Schema.optionalKey(Schema.String),
})

const parseAuthHeader = (header: string) =>
  new URLSearchParams(header.replace(AUTH_HEADER_PREFIX, "").replace(/,\s*/g, "&"))

const mergeAuthParams = (url: string, header: Option.Option<string>) => {
  const params = new URL(url, "http://localhost").searchParams

  if (Option.isSome(header)) {
    for (const [name, value] of parseAuthHeader(header.value)) {
      params.set(name, value)
    }
  }

  return params
}

export const readSentryAuth = Effect.fn("relay.readSentryAuth")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const params = mergeAuthParams(
    request.url,
    Option.fromUndefinedOr(request.headers["x-sentry-auth"]),
  )
  const auth = Schema.decodeUnknownOption(sentryAuthSchema)(Object.fromEntries(params))

  if (Option.isNone(auth)) {
    return yield* new UnauthenticatedError({ detail: "缺少鉴权信息" })
  }

  const unsupported = Option.filter(
    Option.fromUndefinedOr(auth.value.sentry_version),
    (version) => version !== SUPPORTED_PROTOCOL_VERSION,
  )
  if (Option.isSome(unsupported)) {
    return yield* new UnsupportedProtocolVersion({
      detail: `不支持的协议版本 ${unsupported.value}`,
      version: unsupported.value,
    })
  }

  return auth.value
})
