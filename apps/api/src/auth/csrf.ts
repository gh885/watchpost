import { DeniedError } from "@watchpost/failure"
import { Effect } from "effect"
import { HttpMiddleware, HttpServerRequest, HttpServerRespondable } from "effect/http"
import { NetAddress } from "effect/net"

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"])

const originOf = (value: string): string | null => {
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

export const isTrustedProxy = (address: NetAddress.IpAddress) =>
  NetAddress.isLoopback(address) ||
  (NetAddress.isIpv4Address(address)
    ? NetAddress.isPrivate(address)
    : NetAddress.isUniqueLocal(address))

export const allowedOriginsOf = (
  trustedOrigins: readonly string[],
  urls: readonly string[],
): ReadonlySet<string> => {
  const allowed = new Set<string>(trustedOrigins)
  for (const url of urls) {
    const parsed = originOf(url)
    if (parsed !== null) allowed.add(parsed)
  }
  return allowed
}

export const csrfGuard = (allowedOrigins: ReadonlySet<string>) =>
  HttpMiddleware.make((app) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      if (
        SAFE_METHODS.has(request.method) ||
        request.url.startsWith("/api/auth/") ||
        request.headers.authorization !== undefined ||
        request.headers.cookie === undefined
      ) {
        return yield* app
      }
      const fetchSite = request.headers["sec-fetch-site"]
      if (fetchSite !== undefined && !ALLOWED_FETCH_SITES.has(fetchSite)) {
        return yield* HttpServerRespondable.toResponse(
          new DeniedError({ detail: "跨站请求已被拒绝" }),
        )
      }
      const origin = request.headers.origin
      if (origin !== undefined) {
        if (!allowedOrigins.has(origin)) {
          return yield* HttpServerRespondable.toResponse(
            new DeniedError({ detail: "请求来源未受信任" }),
          )
        }
        return yield* app
      }
      const referer = request.headers.referer
      if (referer !== undefined) {
        const refererOrigin = originOf(referer)
        if (refererOrigin === null || !allowedOrigins.has(refererOrigin)) {
          return yield* HttpServerRespondable.toResponse(
            new DeniedError({ detail: "请求来源未受信任" }),
          )
        }
      }
      return yield* app
    }),
  )
