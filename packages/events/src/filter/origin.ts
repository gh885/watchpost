import { Option } from "effect"

type SchemeDomainPort = {
  readonly scheme: Option.Option<string>
  readonly domain: Option.Option<string>
  readonly port: Option.Option<string>
}

const normalizePart = (value: string): Option.Option<string> =>
  value === "*" ? Option.none() : Option.some(value.toLowerCase())

const parseSchemeDomainPort = (raw: string): SchemeDomainPort => {
  const url = raw.trim()
  const schemeIdx = url.indexOf("://")
  const scheme = schemeIdx === -1 ? Option.none() : normalizePart(url.slice(0, schemeIdx))
  const rest = schemeIdx === -1 ? url : url.slice(schemeIdx + 3)

  const slashIdx = rest.indexOf("/")
  const domainPort = slashIdx === -1 ? rest : rest.slice(0, slashIdx)

  const ipv6EndIdx = domainPort.lastIndexOf("]")
  const portSepIdx =
    ipv6EndIdx === -1
      ? domainPort.lastIndexOf(":")
      : (() => {
          const offset = domainPort.slice(ipv6EndIdx).lastIndexOf(":")
          return offset === -1 ? -1 : ipv6EndIdx + offset
        })()

  if (portSepIdx === -1) {
    return { scheme, domain: normalizePart(domainPort), port: Option.none() }
  }
  return {
    scheme,
    domain: normalizePart(domainPort.slice(0, portSepIdx)),
    port: normalizePart(domainPort.slice(portSepIdx + 1)),
  }
}

export const hostMatchesOrIsSubdomainOf = (host: string, domain: string): boolean => {
  const lowerHost = host.toLowerCase()
  const lowerDomain = domain.toLowerCase()
  if (lowerDomain === "" || !lowerHost.endsWith(lowerDomain)) return false
  const prefixLength = lowerHost.length - lowerDomain.length
  return prefixLength === 0 || lowerHost[prefixLength - 1] === "."
}

const isWildcardAll = (origin: SchemeDomainPort): boolean =>
  Option.isNone(origin.scheme) && Option.isNone(origin.domain) && Option.isNone(origin.port)

const matchesOriginEntry = (target: SchemeDomainPort, rule: SchemeDomainPort): boolean => {
  if (
    Option.isSome(rule.scheme) &&
    (!Option.isSome(target.scheme) || target.scheme.value !== rule.scheme.value)
  ) {
    return false
  }
  if (
    Option.isSome(rule.port) &&
    (!Option.isSome(target.port) || target.port.value !== rule.port.value)
  ) {
    return false
  }
  if (Option.isNone(rule.domain)) return true
  if (Option.isNone(target.domain)) return false
  if (target.domain.value === rule.domain.value) return true

  if (rule.domain.value.startsWith("*")) {
    const suffix = rule.domain.value.slice(1)
    const stripped = suffix.startsWith(".") ? suffix.slice(1) : suffix
    return hostMatchesOrIsSubdomainOf(target.domain.value, stripped)
  }
  return false
}

export const matchesAnyOrigin = (
  origin: Option.Option<string>,
  allowedDomains: readonly string[],
): boolean => {
  if (Option.isNone(origin) || allowedDomains.length === 0) return true
  const parsedRules = allowedDomains
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "")
    .map(parseSchemeDomainPort)
  if (parsedRules.length === 0) return true
  if (parsedRules.some(isWildcardAll)) return true

  const target = parseSchemeDomainPort(origin.value)
  return parsedRules.some((rule) => matchesOriginEntry(target, rule))
}
