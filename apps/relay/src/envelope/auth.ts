import { UnsupportedProtocolVersion } from "@watchpost/contract"
import { UnauthenticatedError } from "@watchpost/failure"
import { Effect, Option, Schema } from "effect"
import { HttpServerRequest } from "effect/http"

const SUPPORTED_PROTOCOL_VERSION = "7"
const AUTH_HEADER_PREFIX = /^Sentry\s+/iu

const decodeSentryAuth = Schema.decodeUnknownOption(
  Schema.Struct({
    sentry_key: Schema.String,
    sentry_version: Schema.optionalKey(Schema.String),
    sentry_client: Schema.optionalKey(Schema.String),
    sentry_secret: Schema.optionalKey(Schema.String),
  }),
)

const unquote = (value: string) =>
  value.length >= 2 && value.startsWith('"') && value.endsWith('"')
    ? value.slice(1, -1).replace(/\\(.)/gu, "$1")
    : value

const parseAuthParams = (header: string): readonly (readonly [string, string])[] => {
  const body = header.trim().replace(AUTH_HEADER_PREFIX, "")
  const entries: [string, string][] = []
  let start = 0
  let inQuotes = false
  let escaped = false
  for (let i = 0; i <= body.length; i++) {
    const ch = i < body.length ? body[i] : ","
    if (inQuotes && i < body.length) {
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') inQuotes = false
      continue
    }
    if (ch === '"') {
      inQuotes = true
      continue
    }
    if (ch !== ",") continue
    const segment = body.slice(start, i)
    start = i + 1
    const eq = segment.indexOf("=")
    if (eq === -1) continue
    const name = segment.slice(0, eq).trim()
    if (name.length === 0) continue
    entries.push([name, unquote(segment.slice(eq + 1).trim())])
  }
  return entries
}

export const readSentryAuth = Effect.fn("relay.readSentryAuth")(function* (
  request: HttpServerRequest.HttpServerRequest,
) {
  const params = new Map<string, string>()
  const url = HttpServerRequest.toURL(request)
  if (Option.isSome(url)) {
    for (const [name, value] of url.value.searchParams) params.set(name, value)
  }
  const header = request.headers["x-sentry-auth"]
  if (header !== undefined) {
    for (const [name, value] of parseAuthParams(header)) params.set(name, value)
  }
  const auth = decodeSentryAuth(Object.fromEntries(params))
  if (Option.isNone(auth)) return yield* new UnauthenticatedError({ detail: "缺少鉴权信息" })
  const version = auth.value.sentry_version
  if (version !== undefined && version !== SUPPORTED_PROTOCOL_VERSION) {
    return yield* new UnsupportedProtocolVersion({ detail: `不支持的协议版本 ${version}`, version })
  }
  return auth.value
})
