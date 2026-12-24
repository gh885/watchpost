import type { Event, RawEvent, User } from "@watchpost/events/interfaces"
import { parse as parseUserAgent, type Parser } from "bowser"
import { Option, Predicate } from "effect"

import { MAX_FIELD_LENGTH, cleanNonEmpty, present } from "./text.ts"

const AUTO_IP_TOKEN = "{{auto}}"
const MAX_USER_AGENT_LENGTH = 1024
const CLIENT_HINT_BRAND_PATTERN = /"([^"]*)";v="([^"]*)"/u
const IGNORED_BRAND_MARKERS = ["Brand", "Chromium", "Gecko", "WebKit"] as const

export type ClientHints = {
  readonly secChUa: Option.Option<string>
  readonly secChUaPlatform: Option.Option<string>
  readonly secChUaPlatformVersion: Option.Option<string>
  readonly secChUaModel: Option.Option<string>
}

export type RequestMetadata = {
  readonly clientIp: Option.Option<string>
  readonly userAgent: Option.Option<string>
  readonly clientHints: ClientHints
}

type RawRecord = Record<string, unknown>

const isRecord = (value: unknown): value is RawRecord =>
  Predicate.isObject(value) && !Array.isArray(value)

const nonEmptyText = (value: unknown): Option.Option<string> =>
  typeof value === "string" ? cleanNonEmpty(Option.some(value), MAX_FIELD_LENGTH) : Option.none()

const unquoteHint = (value: Option.Option<string>): Option.Option<string> =>
  Option.flatMap(value, (text) => nonEmptyText(text.replaceAll('"', "")))

const extractHeaderMap = (headers: unknown): Map<string, string> => {
  const map = new Map<string, string>()
  if (Array.isArray(headers)) {
    for (const item of headers) {
      if (Array.isArray(item) && item.length === 2 && typeof item[0] === "string") {
        const key = item[0].toLowerCase()
        if (typeof item[1] === "string" && !map.has(key)) map.set(key, item[1])
      }
    }
    return map
  }
  if (isRecord(headers)) {
    for (const [key, value] of Object.entries(headers)) {
      if (typeof value === "string") map.set(key.toLowerCase(), value)
    }
  }
  return map
}

const headerOrFallback = (
  headers: ReadonlyMap<string, string>,
  name: string,
  fallback: Option.Option<string>,
): Option.Option<string> => {
  const fromEvent = headers.get(name)
  if (fromEvent !== undefined && fromEvent.trim() !== "") return Option.some(fromEvent)
  return fallback
}

const parseBrowserFromClientHints = (
  secChUa: Option.Option<string>,
): Option.Option<{ readonly name: string; readonly version: string }> =>
  Option.flatMap(secChUa, (header) => {
    for (const segment of header.split(",")) {
      if (IGNORED_BRAND_MARKERS.some((marker) => segment.includes(marker))) continue
      const match = CLIENT_HINT_BRAND_PATTERN.exec(segment)
      if (match === null) continue
      const rawName = match[1]?.trim() ?? ""
      const rawVersion = match[2]?.trim() ?? ""
      if (rawName === "" || rawVersion === "") return Option.none()
      const name = rawName === "Google Chrome" ? "Chrome" : rawName
      return Option.some({
        name: name.slice(0, MAX_FIELD_LENGTH),
        version: rawVersion.slice(0, MAX_FIELD_LENGTH),
      })
    }
    return Option.none()
  })

const parseOsFromClientHints = (
  hints: ClientHints,
): Option.Option<{ readonly name: string; readonly version?: string }> =>
  Option.map(unquoteHint(hints.secChUaPlatform), (name) => ({
    name,
    ...present("version", unquoteHint(hints.secChUaPlatformVersion)),
  }))

const parseDeviceFromClientHints = (
  hints: ClientHints,
): Option.Option<{ readonly model: string }> =>
  Option.map(unquoteHint(hints.secChUaModel), (model) => ({ model }))

const parseUaString = (ua: Option.Option<string>): Option.Option<Parser.ParsedResult> =>
  Option.flatMap(ua, (raw) => {
    const trimmed = raw.trim().slice(0, MAX_USER_AGENT_LENGTH)
    if (trimmed === "") return Option.none()
    return Option.some(parseUserAgent(trimmed))
  })

const browserFromUa = (
  parsed: Option.Option<Parser.ParsedResult>,
): Option.Option<{ readonly name: string; readonly version?: string }> =>
  Option.flatMap(parsed, ({ browser }) =>
    Option.map(nonEmptyText(browser.name), (name) => ({
      name,
      ...present("version", nonEmptyText(browser.version)),
    })),
  )

const osFromUa = (
  parsed: Option.Option<Parser.ParsedResult>,
): Option.Option<{ readonly name: string; readonly version?: string }> =>
  Option.flatMap(parsed, ({ os }) =>
    Option.map(nonEmptyText(os.name), (name) => ({
      name,
      ...present(
        "version",
        Option.orElse(nonEmptyText(os.version), () => nonEmptyText(os.versionName)),
      ),
    })),
  )

const deviceFromUa = (
  parsed: Option.Option<Parser.ParsedResult>,
): Option.Option<{
  readonly family?: string
  readonly model?: string
  readonly brand?: string
}> =>
  Option.flatMap(parsed, ({ platform }) => {
    const model = nonEmptyText(platform.model)
    const brand = nonEmptyText(platform.vendor)
    if (Option.isNone(model) && Option.isNone(brand)) return Option.none()
    const family = Option.orElse(model, () => brand)
    return Option.some({
      ...present("family", family),
      ...present("model", model),
      ...present("brand", brand),
    })
  })

const readInferIpSetting = (raw: RawEvent): "auto" | "never" | "default" => {
  if (!isRecord(raw.sdk) || !isRecord(raw.sdk.settings)) return "default"
  const setting = raw.sdk.settings.infer_ip
  if (setting === "auto" || setting === "never") return setting
  return "default"
}

const readRemoteAddr = (raw: RawEvent): Option.Option<string> => {
  if (!isRecord(raw.request) || !isRecord(raw.request.env)) return Option.none()
  const value = raw.request.env.REMOTE_ADDR
  if (typeof value !== "string") return Option.none()
  const trimmed = value.trim()
  if (trimmed === "" || trimmed === AUTO_IP_TOKEN) return Option.none()
  return Option.some(trimmed)
}

const removeAutoIp = (user: User | undefined): User | undefined => {
  if (user === undefined || user.ip_address !== AUTO_IP_TOKEN) return user
  const { ip_address: _removed, ...rest } = user
  return Object.keys(rest).length === 0 ? undefined : rest
}

const removeAutoIpFromRaw = (raw: RawEvent): RawEvent => {
  if (!isRecord(raw.user) || raw.user.ip_address !== AUTO_IP_TOKEN) return raw
  const { ip_address: _removed, ...rest } = raw.user
  if (Object.keys(rest).length === 0) {
    const { user: _dropped, ...nextRaw } = raw
    return nextRaw
  }
  return { ...raw, user: rest }
}

const stripAutoIp = (
  event: Event,
  raw: RawEvent,
): { readonly event: Event; readonly raw: RawEvent } => {
  const nextUser = removeAutoIp(event.user)
  if (nextUser === undefined) {
    const { user: _dropped, ...rest } = event
    return { event: rest, raw: removeAutoIpFromRaw(raw) }
  }
  return { event: { ...event, user: nextUser }, raw: removeAutoIpFromRaw(raw) }
}

const applyInferredIp = (
  event: Event,
  raw: RawEvent,
  clientIp: Option.Option<string>,
): { readonly event: Event; readonly raw: RawEvent } => {
  const inferSetting = readInferIpSetting(raw)
  const rawUser = isRecord(raw.user) ? raw.user : undefined
  const currentIp =
    event.user?.ip_address ??
    (typeof rawUser?.ip_address === "string" ? rawUser.ip_address : undefined)

  if (inferSetting === "never") return stripAutoIp(event, raw)

  const shouldInfer =
    currentIp === AUTO_IP_TOKEN || (currentIp === undefined && inferSetting === "auto")
  if (!shouldInfer) return { event, raw }

  const candidate = Option.orElse(readRemoteAddr(raw), () => clientIp)
  if (Option.isNone(candidate)) return stripAutoIp(event, raw)

  const nextUser: User = { ...event.user, ip_address: candidate.value }
  const nextRawUser: RawRecord = { ...rawUser, ip_address: candidate.value }
  return {
    event: { ...event, user: nextUser },
    raw: { ...raw, user: nextRawUser },
  }
}

const applyUserAgentContexts = (
  event: Event,
  raw: RawEvent,
  request: RequestMetadata,
): RawEvent => {
  const headers = extractHeaderMap(isRecord(raw.request) ? raw.request.headers : undefined)
  const effectiveHints: ClientHints = {
    secChUa: headerOrFallback(headers, "sec-ch-ua", request.clientHints.secChUa),
    secChUaPlatform: headerOrFallback(
      headers,
      "sec-ch-ua-platform",
      request.clientHints.secChUaPlatform,
    ),
    secChUaPlatformVersion: headerOrFallback(
      headers,
      "sec-ch-ua-platform-version",
      request.clientHints.secChUaPlatformVersion,
    ),
    secChUaModel: headerOrFallback(headers, "sec-ch-ua-model", request.clientHints.secChUaModel),
  }
  const effectiveUa = headerOrFallback(headers, "user-agent", request.userAgent)

  const existingContexts = isRecord(raw.contexts) ? raw.contexts : {}
  const platform = event.platform?.trim().toLowerCase()
  const osKey = platform === "javascript" ? "os" : "client_os"

  const needsBrowser = existingContexts.browser === undefined
  const needsOs = existingContexts[osKey] === undefined
  const needsDevice = existingContexts.device === undefined
  if (!needsBrowser && !needsOs && !needsDevice) return raw

  const browserHint = needsBrowser
    ? parseBrowserFromClientHints(effectiveHints.secChUa)
    : Option.none()
  const osHint = needsOs ? parseOsFromClientHints(effectiveHints) : Option.none()
  const deviceHint = needsDevice ? parseDeviceFromClientHints(effectiveHints) : Option.none()

  const needsUa =
    (needsBrowser && Option.isNone(browserHint)) ||
    (needsOs && Option.isNone(osHint)) ||
    (needsDevice && Option.isNone(deviceHint))
  const parsedUa = needsUa ? parseUaString(effectiveUa) : Option.none()

  const browser = needsBrowser
    ? Option.orElse(browserHint, () => browserFromUa(parsedUa))
    : Option.none()
  const os = needsOs ? Option.orElse(osHint, () => osFromUa(parsedUa)) : Option.none()
  const device = needsDevice
    ? Option.orElse(deviceHint, () => deviceFromUa(parsedUa))
    : Option.none()

  if (Option.isNone(browser) && Option.isNone(os) && Option.isNone(device)) return raw

  return {
    ...raw,
    contexts: {
      ...existingContexts,
      ...present("browser", browser),
      ...present(osKey, os),
      ...present("device", device),
    },
  }
}

export const inferClientContext = (
  event: Event,
  raw: RawEvent,
  request: RequestMetadata,
): { readonly event: Event; readonly raw: RawEvent } => {
  const withIp = applyInferredIp(event, raw, request.clientIp)
  return {
    event: withIp.event,
    raw: applyUserAgentContexts(withIp.event, withIp.raw, request),
  }
}
