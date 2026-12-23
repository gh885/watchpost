import type { RawSpan } from "./model.ts"
import { spanStringData } from "./span.ts"

const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu
const HASH_SEGMENT_PATTERN = /\b[0-9a-f]{16,64}\b/giu
const INT_PATTERN = /-?\b\d+\b/gu
const SQL_SINGLE_QUOTED = /'(?:''|[^'])*'/gu
const SQL_NUMBER = /-?\b(?:\d+\.)?\d+(?:[eE][+-]?\d+)?\b/gu
const SQL_BOOL = /\b(?:true|false)\b/giu
const SQL_IN_LIST = /\bIN\s*\(\s*\?(?:\s*,\s*\?)*\s*\)/giu
const SQL_WHITESPACE = /\s+/gu
const SQL_PARAMETER_PATTERN = new RegExp(
  `${SQL_SINGLE_QUOTED.source}|${SQL_BOOL.source}|${SQL_NUMBER.source}|\\?|\\$\\d+|%s`,
  "iu",
)

export const containsSqlParameter = (description: string): boolean =>
  SQL_PARAMETER_PATTERN.test(description)

const nonEmptyString = (record: Record<string, unknown>, key: string): string | undefined => {
  const value = record[key]
  return typeof value === "string" && value.length > 0 ? value : undefined
}

export const stableHash = (input: string): string => {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")
}

const normalizeSql = (description: string): string =>
  description
    .replace(SQL_SINGLE_QUOTED, "?")
    .replace(SQL_NUMBER, "?")
    .replace(SQL_BOOL, "?")
    .replace(SQL_IN_LIST, "IN (?)")
    .replace(SQL_WHITESPACE, " ")
    .trim()

export const parameterizeUrl = (rawUrl: string): string => {
  const parsed = URL.parse(rawUrl, "http://placeholder.local")
  if (parsed === null) {
    return rawUrl.split("?")[0]?.replace(UUID_PATTERN, "*").replace(INT_PATTERN, "*") ?? rawUrl
  }
  const path = parsed.pathname
    .replace(UUID_PATTERN, "*")
    .replace(HASH_SEGMENT_PATTERN, "*")
    .replace(INT_PATTERN, "*")
  return parsed.hostname === "placeholder.local"
    ? path
    : `${parsed.protocol}//${parsed.host}${path}`
}

export const extractUrlFromSpan = (span: RawSpan): string => {
  const fromData = spanStringData(span, ["url", "http.url"])
  if (fromData !== undefined) return fromData
  const trimmed = span.description.trim()
  const parts = trimmed.split(/\s+/u)
  if (parts.length >= 2 && /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/iu.test(parts[0] ?? "")) {
    return parts[1] ?? ""
  }
  return trimmed
}

export const extractHost = (rawUrl: string): string => {
  const parsed = URL.parse(rawUrl, "http://placeholder.local")
  return parsed === null || parsed.hostname === "placeholder.local" ? "" : parsed.host.toLowerCase()
}

export const extractPathname = (rawUrl: string): string =>
  URL.parse(rawUrl, "http://placeholder.local")?.pathname ?? rawUrl.split("?")[0] ?? rawUrl

export const computeSpanHash = (
  op: string,
  description: string,
  data: Record<string, unknown>,
): string => {
  if (op.startsWith("db")) {
    return stableHash(`${op}:${normalizeSql(description)}`)
  }
  if (op.startsWith("http")) {
    const method = nonEmptyString(data, "http.method") ?? description.trim().split(/\s+/u)[0] ?? ""
    const url =
      nonEmptyString(data, "url") ??
      nonEmptyString(data, "http.url") ??
      description.trim().split(/\s+/u)[1] ??
      description
    return stableHash(`${op}:${method.toUpperCase()}:${parameterizeUrl(url)}`)
  }
  if (op.startsWith("resource.")) {
    return stableHash(`${op}:${parameterizeUrl(description)}`)
  }
  return stableHash(`${op}:${description}`)
}
