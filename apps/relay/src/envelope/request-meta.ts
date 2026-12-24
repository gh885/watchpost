import { isIP } from "node:net"

import type { RequestMetadata } from "@watchpost/events"
import { Option } from "effect"
import type { HttpServerRequest } from "effect/http"

const FORWARDED_IP_HEADERS = [
  "cf-connecting-ip",
  "x-vercel-forwarded-for",
  "x-sentry-forwarded-for",
  "x-forwarded-for",
] as const

const MAX_HEADER_LENGTH = 1024

const normalizeIp = (raw: string): Option.Option<string> => {
  const trimmed = raw.trim()
  if (trimmed === "") return Option.none()
  const unmapped = trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed
  return isIP(unmapped) !== 0 ? Option.some(unmapped) : Option.none()
}

const firstValidIp = (headerValue: string): Option.Option<string> => {
  for (const part of headerValue.split(",")) {
    const ip = normalizeIp(part)
    if (Option.isSome(ip)) return ip
  }
  return Option.none()
}

const readHeader = (
  request: HttpServerRequest.HttpServerRequest,
  name: string,
): Option.Option<string> => {
  const value = request.headers[name]
  if (value === undefined) return Option.none()
  const trimmed = value.trim().slice(0, MAX_HEADER_LENGTH)
  return trimmed === "" ? Option.none() : Option.some(trimmed)
}

const readClientIp = (request: HttpServerRequest.HttpServerRequest): Option.Option<string> => {
  for (const header of FORWARDED_IP_HEADERS) {
    const raw = request.headers[header]
    if (raw === undefined) continue
    const ip = firstValidIp(raw)
    if (Option.isSome(ip)) return ip
  }
  return Option.flatMap(request.remoteAddress, normalizeIp)
}

export const readRequestOrigin = (
  request: HttpServerRequest.HttpServerRequest,
): Option.Option<string> =>
  Option.orElse(readHeader(request, "origin"), () => readHeader(request, "referer"))

export const readRequestMetadata = (
  request: HttpServerRequest.HttpServerRequest,
): RequestMetadata => ({
  clientIp: readClientIp(request),
  userAgent: readHeader(request, "user-agent"),
  clientHints: {
    secChUa: readHeader(request, "sec-ch-ua"),
    secChUaPlatform: readHeader(request, "sec-ch-ua-platform"),
    secChUaPlatformVersion: readHeader(request, "sec-ch-ua-platform-version"),
    secChUaModel: readHeader(request, "sec-ch-ua-model"),
  },
})
