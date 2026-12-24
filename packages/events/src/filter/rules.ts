import type { Event, RawEvent } from "@watchpost/events/interfaces"
import type { InboundFilters } from "@watchpost/projects"
import { Option, Predicate } from "effect"

import { matchesAnyGlob } from "./glob.ts"
import { matchesAnyIp } from "./ip.ts"
import { hostMatchesOrIsSubdomainOf } from "./origin.ts"

export type FilterReason =
  | "ip-address"
  | "release-version"
  | "error-message"
  | "browser-extensions"
  | "localhost"
  | "web-crawlers"
  | "filtered-transaction"

export type FilterEventInput = {
  readonly event: Event
  readonly raw: RawEvent
  readonly clientIp: Option.Option<string>
  readonly userAgent: Option.Option<string>
}

const LOCAL_IPS = new Set(["127.0.0.1", "::1"])
const LOCAL_DOMAINS = ["127.0.0.1", "localhost"] as const
const LOCAL_DOMAIN_SET = new Set<string>(LOCAL_DOMAINS)
const ANONYMOUS_FRAMES = new Set(["<anonymous>", "[native code]"])
const AUTO_IP_TOKEN = "{{auto}}"

const EXTENSION_EXC_VALUES =
  /top\.GLOBALS|originalCreateNotification|canvas\.contentDocument|MyApp_RemoveAllHighlights|http:\/\/tt\.epicplay\.com|Can't\sfind\svariable:\sZiteReader|jigsaw\sis\snot\sdefined|ComboSearch\sis\snot\sdefined|http:\/\/loading\.retry\.widdit\.com\/|atomicFindClose|fb_xd_fragment|bmi_SafeAddOnload|EBCallBackMessageReceived|_gCrWeb|conduitPage|null\sis\snot\san\sobject\s\(evaluating\s'elt\.parentNode'\)|plugin\.setSuspendState\sis\snot\sa\sfunction|Extension\scontext\sinvalidated|webkit-masked-url:|can't\saccess\sdead\sobject|Cannot\sredefine\sproperty:\s(?:solana|ethereum|googletag)|undefined\sis\snot\san\sobject\s\(evaluating\s'a\..'\)|Permission\sdenied\sto\saccess\sproperty\s|Can't\sfind\svariable:\sgmo/iu

const EXTENSION_EXC_SOURCES =
  /graph\.facebook\.com|connect\.facebook\.net|eatdifferent\.com\.woopra-ns\.com|static\.woopra\.com\/js\/woopra\.js|^chrome(?:-extension)?:\/\/|^moz-extension:\/\/|^safari(?:-web)?-extension:\/\/|webkit-masked-url|127\.0\.0\.1:4001\/isrunning|webappstoolbarba\.texthelp\.com\/|metrics\.itunes\.apple\.com\.edgesuite\.net\/|kaspersky-labs\.com/iu

const WEB_CRAWLERS =
  /Mediapartners-Google|AdsBot-Google|Googlebot|FeedFetcher-Google|Storebot-Google|BingBot|BingPreview|Baiduspider|Slurp|Sogou|facebook|meta-|ia_archiver|bots?(?:[/\s);]|$)|spider(?:[/\s);]|$)|Slack|Calypso\sAppCrawler|pingdom|lyticsbot|AWS\sSecurity\sScanner|HubSpot\sCrawler|Bytespider|Better\sUptime|Cloudflare-Healthchecks|GTmetrix|BrightEdgeOnCrawl|ELB-HealthChecker|naver\.me\/spd|ClaudeBot|CCBot|OAI-SearchBot|GPTBot|PerplexityBot|Applebot|DuckDuckBot|Lightpanda/iu

const ALLOWED_WEB_CRAWLERS = /Slackbot\s1\.\d+|SentryUptimeBot|ChatGPT-User/iu

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Predicate.isObject(value) && !Array.isArray(value)

const readRequestHeader = (raw: RawEvent, targetName: string): Option.Option<string> => {
  if (!isRecord(raw.request)) return Option.none()
  const headers = raw.request.headers
  const lower = targetName.toLowerCase()
  if (Array.isArray(headers)) {
    for (const item of headers) {
      if (
        Array.isArray(item) &&
        item.length === 2 &&
        typeof item[0] === "string" &&
        item[0].toLowerCase() === lower &&
        typeof item[1] === "string"
      ) {
        return Option.some(item[1])
      }
    }
    return Option.none()
  }
  if (isRecord(headers)) {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === lower && typeof value === "string") {
        return Option.some(value)
      }
    }
  }
  return Option.none()
}

const matchesErrorMessage = (event: Event, patterns: readonly string[]): boolean => {
  if (patterns.length === 0) return false
  const messageText = event.message?.formatted ?? event.message?.template
  if (
    messageText !== undefined &&
    matchesAnyGlob(messageText, patterns, { substringLiteral: true })
  ) {
    return true
  }
  for (const entry of event.exception?.values ?? []) {
    const ty = entry.type ?? ""
    const val = entry.value ?? ""
    const combined = ty === "" ? val : val === "" ? ty : `${ty}: ${val}`
    if (combined !== "" && matchesAnyGlob(combined, patterns, { substringLiteral: true })) {
      return true
    }
  }
  return false
}

const parseUrlHostAndScheme = (
  raw: RawEvent,
): Option.Option<{ readonly scheme: string; readonly host: string }> => {
  if (!isRecord(raw.request) || typeof raw.request.url !== "string") return Option.none()
  try {
    const parsed = new URL(raw.request.url)
    return Option.some({
      scheme: parsed.protocol.replace(/:$/u, "").toLowerCase(),
      host: parsed.hostname.toLowerCase(),
    })
  } catch {
    return Option.none()
  }
}

const matchesLocalhost = (input: FilterEventInput): boolean => {
  const userIp = input.event.user?.ip_address
  const effectiveIp = userIp === AUTO_IP_TOKEN ? Option.getOrUndefined(input.clientIp) : userIp
  if (effectiveIp !== undefined && LOCAL_IPS.has(effectiveIp.trim())) return true

  const urlInfo = parseUrlHostAndScheme(input.raw)
  if (Option.isSome(urlInfo)) {
    if (urlInfo.value.scheme === "file") return true
    if (LOCAL_DOMAINS.some((domain) => hostMatchesOrIsSubdomainOf(urlInfo.value.host, domain))) {
      return true
    }
  }

  for (const headerName of ["host", "x-forwarded-host"]) {
    const header = readRequestHeader(input.raw, headerName)
    if (Option.isNone(header)) continue
    const hostPart = header.value.split(":")[0]?.trim().toLowerCase() ?? ""
    if (LOCAL_DOMAIN_SET.has(hostPart)) return true
  }
  return false
}

const matchesBrowserExtension = (event: Event): boolean => {
  const first = event.exception?.values[0]
  if (first === undefined) return false
  if (first.value !== undefined && EXTENSION_EXC_VALUES.test(first.value)) return true
  const frames = first.stacktrace?.frames ?? []
  for (let index = frames.length - 1; index >= 0; index--) {
    const frame = frames[index]
    const path = frame?.abs_path ?? frame?.filename
    if (path === undefined || ANONYMOUS_FRAMES.has(path)) continue
    return EXTENSION_EXC_SOURCES.test(path)
  }
  return false
}

const readBrowserContextName = (raw: RawEvent): Option.Option<string> => {
  if (!isRecord(raw.contexts) || !isRecord(raw.contexts.browser)) return Option.none()
  return typeof raw.contexts.browser.name === "string"
    ? Option.some(raw.contexts.browser.name)
    : Option.none()
}

const matchesWebCrawler = (input: FilterEventInput): boolean => {
  const candidate = Option.orElse(readRequestHeader(input.raw, "user-agent"), () =>
    Option.orElse(input.userAgent, () => readBrowserContextName(input.raw)),
  )
  if (Option.isNone(candidate)) return false
  return WEB_CRAWLERS.test(candidate.value) && !ALLOWED_WEB_CRAWLERS.test(candidate.value)
}

export const filterEvent = (
  input: FilterEventInput,
  config: InboundFilters,
): Option.Option<FilterReason> => {
  if (matchesAnyIp(input.clientIp, config.clientIps)) return Option.some("ip-address")
  if (
    input.event.release !== undefined &&
    config.releases.length > 0 &&
    matchesAnyGlob(input.event.release, config.releases)
  ) {
    return Option.some("release-version")
  }
  if (matchesErrorMessage(input.event, config.errorMessages)) {
    return Option.some("error-message")
  }
  if (config.localhost && matchesLocalhost(input)) return Option.some("localhost")
  if (config.browserExtensions && matchesBrowserExtension(input.event)) {
    return Option.some("browser-extensions")
  }
  if (config.webCrawlers && matchesWebCrawler(input)) return Option.some("web-crawlers")
  if (
    input.event.type === "transaction" &&
    input.event.transaction !== undefined &&
    config.ignoreTransactions.length > 0 &&
    matchesAnyGlob(input.event.transaction, config.ignoreTransactions)
  ) {
    return Option.some("filtered-transaction")
  }
  return Option.none()
}
