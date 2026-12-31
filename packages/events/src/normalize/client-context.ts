import type { Event, RawEvent, User } from "@watchpost/events/interfaces"
import { type ClientHints as BowserClientHints, parse as parseUserAgent, type Parser } from "bowser"
import { Option, Predicate } from "effect"

import { AUTO_IP_TOKEN, requestHeaderMap } from "../request-headers.ts"
import { MAX_FIELD_LENGTH, cleanNonEmpty, present } from "./text.ts"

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

const nonEmptyText = (value: unknown): Option.Option<string> =>
  typeof value === "string" ? cleanNonEmpty(Option.some(value), MAX_FIELD_LENGTH) : Option.none()

const unquoteHint = (value: Option.Option<string>): Option.Option<string> =>
  Option.flatMap(value, (text) => nonEmptyText(text.replaceAll('"', "")))

const headerOrFallback = (
  headers: ReadonlyMap<string, string>,
  name: string,
  fallback: Option.Option<string>,
): Option.Option<string> => {
  const fromEvent = headers.get(name)
  if (fromEvent !== undefined && fromEvent.trim() !== "") return Option.some(fromEvent)
  return fallback
}

type Brand = { readonly brand: string; readonly version: string }

const parseBrands = (secChUa: Option.Option<string>): readonly Brand[] =>
  Option.match(secChUa, {
    onNone: () => [],
    onSome: (header) => {
      const brands: Brand[] = []
      for (const segment of header.split(",")) {
        const match = CLIENT_HINT_BRAND_PATTERN.exec(segment)
        if (match === null) continue
        const brand = match[1]?.trim() ?? ""
        const version = match[2]?.trim() ?? ""
        if (brand === "" || version === "") continue
        brands.push({ brand, version })
      }
      return brands
    },
  })

const parseBrowserFromClientHints = (
  brands: readonly Brand[],
): Option.Option<{ readonly name: string; readonly version: string }> =>
  Option.map(
    Option.fromUndefinedOr(
      brands.find((entry) => !IGNORED_BRAND_MARKERS.some((marker) => entry.brand.includes(marker))),
    ),
    ({ brand, version }) => ({
      name: (brand === "Google Chrome" ? "Chrome" : brand).slice(0, MAX_FIELD_LENGTH),
      version: version.slice(0, MAX_FIELD_LENGTH),
    }),
  )

const toBowserHints = (
  hints: ClientHints,
  brands: readonly Brand[],
): BowserClientHints | undefined => {
  const platform = Option.getOrUndefined(unquoteHint(hints.secChUaPlatform))
  const platformVersion = Option.getOrUndefined(unquoteHint(hints.secChUaPlatformVersion))
  const model = Option.getOrUndefined(unquoteHint(hints.secChUaModel))
  if (
    brands.length === 0 &&
    platform === undefined &&
    platformVersion === undefined &&
    model === undefined
  ) {
    return undefined
  }
  return {
    brands: brands.map(({ brand, version }) => ({ brand, version })),
    ...(platform === undefined ? {} : { platform }),
    ...(platformVersion === undefined ? {} : { platformVersion }),
    ...(model === undefined ? {} : { model }),
  }
}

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

const parseUaString = (
  ua: Option.Option<string>,
  hints: BowserClientHints | undefined,
): Option.Option<Parser.ParsedResult> =>
  Option.flatMap(ua, (raw) => {
    const trimmed = raw.trim().slice(0, MAX_USER_AGENT_LENGTH)
    if (trimmed === "") return Option.none()
    return Option.some(parseUserAgent(trimmed, hints))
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
  if (!Predicate.isObject(raw.sdk) || !Predicate.isObject(raw.sdk.settings)) return "default"
  const setting = raw.sdk.settings.infer_ip
  if (setting === "auto" || setting === "never") return setting
  return "default"
}

const readRemoteAddr = (raw: RawEvent): Option.Option<string> => {
  if (!Predicate.isObject(raw.request) || !Predicate.isObject(raw.request.env)) return Option.none()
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
  if (!Predicate.isObject(raw.user) || raw.user.ip_address !== AUTO_IP_TOKEN) return raw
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
  const rawUser = Predicate.isObject(raw.user) ? raw.user : undefined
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
  const headers = requestHeaderMap(
    Predicate.isObject(raw.request) ? raw.request.headers : undefined,
  )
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

  const existingContexts = Predicate.isObject(raw.contexts) ? raw.contexts : {}
  const platform = event.platform?.trim().toLowerCase()
  const osKey = platform === "javascript" ? "os" : "client_os"

  const needsBrowser = existingContexts.browser === undefined
  const needsOs = existingContexts[osKey] === undefined
  const needsDevice = existingContexts.device === undefined
  if (!needsBrowser && !needsOs && !needsDevice) return raw

  const brands = parseBrands(effectiveHints.secChUa)
  const browserHint = needsBrowser ? parseBrowserFromClientHints(brands) : Option.none()
  const osHint = needsOs ? parseOsFromClientHints(effectiveHints) : Option.none()
  const deviceHint = needsDevice ? parseDeviceFromClientHints(effectiveHints) : Option.none()

  const needsUa =
    (needsBrowser && Option.isNone(browserHint)) ||
    (needsOs && Option.isNone(osHint)) ||
    (needsDevice && Option.isNone(deviceHint))
  const parsedUa = needsUa
    ? parseUaString(effectiveUa, toBowserHints(effectiveHints, brands))
    : Option.none()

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
