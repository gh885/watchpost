import { InvalidRequest, Unauthenticated } from "@watchpost/api"
import { Effect, Option, Schema } from "effect"
import type { HttpServerRequest } from "effect/http"

const SUPPORTED_PROTOCOL_VERSION = "7"
const AUTH_HEADER_PREFIX = /^Sentry\s+/i

const sentryAuthSchema = Schema.Struct({
  sentry_key: Schema.String,
  sentry_version: Schema.optional(Schema.String),
  sentry_client: Schema.optional(Schema.String),
  sentry_secret: Schema.optional(Schema.String),
})

const parseAuthHeader = (header: string) =>
  new URLSearchParams(header.replace(AUTH_HEADER_PREFIX, "").replace(/,\s*/g, "&"))

const mergeAuthParams = (url: string, header: string | undefined) => {
  const params = new URL(url, "http://localhost").searchParams

  if (header !== undefined) {
    for (const [name, value] of parseAuthHeader(header)) {
      params.set(name, value)
    }
  }

  return params
}

export const readSentryAuth = Effect.fn("relay.readSentryAuth")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const params = mergeAuthParams(request.url, request.headers["x-sentry-auth"])
  const auth = Schema.decodeUnknownOption(sentryAuthSchema)(Object.fromEntries(params))

  if (Option.isNone(auth)) {
    return yield* new Unauthenticated({ detail: "缺少鉴权信息" })
  }

  const version = auth.value.sentry_version
  if (version !== undefined && version !== SUPPORTED_PROTOCOL_VERSION) {
    return yield* new InvalidRequest({
      detail: `不支持的协议版本 ${version}`,
      context: { reason: "UnSUPPORTED_PROTOCOL_VERSION", version },
    })
  }

  return auth.value
})
