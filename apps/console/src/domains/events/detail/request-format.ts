import { parseCookie } from "cookie"
import { Option, Predicate } from "effect"

import {
  asRecord,
  asText,
  definedValue,
  isValidHttpUrl,
  occurrenceKeys,
  type Raw,
} from "./raw-fields.ts"

export type RequestView = {
  readonly method: Option.Option<string>
  readonly url: Option.Option<string>
  readonly query: Option.Option<unknown>
  readonly fragment: Option.Option<unknown>
  readonly cookies: Option.Option<unknown>
  readonly headers: Option.Option<unknown>
  readonly env: Option.Option<unknown>
  readonly data: Option.Option<unknown>
  readonly inferredContentType: Option.Option<string>
}

export type RequestRow = {
  readonly id: string
  readonly label: string
  readonly value: unknown
}

export type UrlInfo = {
  readonly fullUrl: string
  readonly path: string
  readonly hostname: string
  readonly parsed: boolean
}

const firstRequestValue = (
  record: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): Option.Option<unknown> => {
  for (const key of keys) {
    const found = definedValue(record[key])
    if (Option.isSome(found)) return found
  }
  return Option.none()
}

export function requestFrom(raw: Raw): Option.Option<RequestView> {
  return Option.flatMap(asRecord(raw.request), (request) => {
    const view: RequestView = {
      method: Option.flatMap(firstRequestValue(request, ["method"]), asText),
      url: Option.flatMap(firstRequestValue(request, ["url"]), asText),
      query: firstRequestValue(request, ["query_string", "query"]),
      fragment: firstRequestValue(request, ["fragment"]),
      cookies: firstRequestValue(request, ["cookies"]),
      headers: firstRequestValue(request, ["headers"]),
      env: firstRequestValue(request, ["env"]),
      data: firstRequestValue(request, ["data"]),
      inferredContentType: Option.flatMap(
        firstRequestValue(request, [
          "inferred_content_type",
          "inferredContentType",
          "content_type",
        ]),
        asText,
      ),
    }
    const hasAny =
      Option.isSome(view.method) ||
      Option.isSome(view.url) ||
      Option.isSome(view.query) ||
      Option.isSome(view.fragment) ||
      Option.isSome(view.cookies) ||
      Option.isSome(view.headers) ||
      Option.isSome(view.env) ||
      Option.isSome(view.data)
    return hasAny ? Option.some(view) : Option.none()
  })
}

const rowsFromEntries = (
  entries: readonly (readonly [string, unknown])[],
): readonly RequestRow[] => {
  const keys = occurrenceKeys(entries, ([label]) => label)
  return entries.map(([label, value], index) => ({ id: keys[index] ?? label, label, value }))
}

const isPairList = (value: unknown): value is readonly (readonly [unknown, unknown])[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((item) => Array.isArray(item) && item.length >= 2)

const pairsFromUnknown = (value: unknown): readonly (readonly [string, unknown])[] => {
  if (isPairList(value)) {
    return value.map(([key, entry]) => [String(key), entry] as const)
  }
  if (!Predicate.isObject(value)) return []
  return Object.entries(value)
}

export const rowsFromUnknown = (value: unknown): readonly RequestRow[] => {
  if (value === undefined || value === null) return []
  const pairs = pairsFromUnknown(value)
  if (pairs.length > 0) return rowsFromEntries(pairs)
  if (typeof value === "string") return [{ id: "data", label: "data", value }]
  return [{ id: "data", label: "data", value }]
}

const queryPairsFromString = (value: string): readonly (readonly [string, unknown])[] => {
  const params = new URLSearchParams(value.startsWith("?") ? value.slice(1) : value)
  return [...params.entries()].map(([key, entry]) => [key, entry] as const)
}

const encodeSearchParams = (value: unknown): string => {
  const params = new URLSearchParams()
  for (const [key, entry] of pairsFromUnknown(value)) {
    params.append(key, typeof entry === "string" ? entry : String(entry))
  }
  return params.toString()
}

export const queryRows = (view: RequestView, parsedUrl: URL | null): readonly RequestRow[] =>
  Option.match(view.query, {
    onNone: () => {
      if (parsedUrl === null || parsedUrl.search === "") return []
      return rowsFromEntries(queryPairsFromString(parsedUrl.search))
    },
    onSome: (value) => {
      if (typeof value === "string") return rowsFromEntries(queryPairsFromString(value))
      return rowsFromUnknown(value)
    },
  })

export const fragmentRows = (view: RequestView, parsedUrl: URL | null): readonly RequestRow[] => {
  const value = Option.match(view.fragment, {
    onNone: () => {
      if (parsedUrl === null || parsedUrl.hash === "") return Option.none()
      return Option.some(parsedUrl.hash.slice(1))
    },
    onSome: (fragment) => Option.some(fragment),
  })
  return Option.match(value, {
    onNone: () => [],
    onSome: (fragment) => {
      if (typeof fragment === "string") {
        return fragment === "" ? [] : [{ id: "data", label: "data", value: fragment }]
      }
      return rowsFromUnknown(fragment)
    },
  })
}

export const cookieRows = (view: RequestView): readonly RequestRow[] =>
  Option.match(view.cookies, {
    onNone: () => [],
    onSome: (value) => {
      if (typeof value === "string") {
        return rowsFromEntries(
          Object.entries(parseCookie(value)).map(([key, entry]) => [key, entry ?? ""] as const),
        )
      }
      return rowsFromUnknown(value)
    },
  })

const headerPairs = (view: RequestView): readonly (readonly [string, string])[] =>
  Option.match(view.headers, {
    onNone: () => [],
    onSome: (value) =>
      pairsFromUnknown(value).map(
        ([key, entry]) => [key, typeof entry === "string" ? entry : String(entry)] as const,
      ),
  })

export const headerRows = (view: RequestView): readonly RequestRow[] =>
  Option.match(view.headers, {
    onNone: () => [],
    onSome: (value) => rowsFromUnknown(value),
  })

export const envRows = (view: RequestView): readonly RequestRow[] =>
  Option.match(view.env, {
    onNone: () => [],
    onSome: (value) => rowsFromUnknown(value),
  })

const urlText = (view: RequestView): string | undefined => {
  const raw = Option.getOrElse(view.url, () => "")
  if (raw === "") return undefined
  const query = Option.match(view.query, {
    onNone: () => undefined,
    onSome: (value) => (typeof value === "string" ? value : encodeSearchParams(value)),
  })
  const fragment = Option.match(view.fragment, {
    onNone: () => undefined,
    onSome: (value) => (typeof value === "string" ? value : undefined),
  })
  let full = raw
  if (query !== undefined && query !== "" && !full.includes("?")) full += `?${query}`
  if (fragment !== undefined && fragment !== "" && !full.includes("#")) full += `#${fragment}`
  return full
}

export const urlInfo = (view: RequestView): UrlInfo => {
  const fullUrl = urlText(view) ?? ""
  if (fullUrl === "" || !isValidHttpUrl(fullUrl)) {
    return { fullUrl, path: "", hostname: "", parsed: false }
  }
  const parsed = URL.parse(fullUrl)
  if (parsed === null) {
    return { fullUrl, path: "", hostname: "", parsed: false }
  }
  return { fullUrl: parsed.href, path: parsed.pathname, hostname: parsed.hostname, parsed: true }
}

export const contentTypeOf = (view: RequestView): string | undefined => {
  const explicit = Option.getOrUndefined(view.inferredContentType)
  if (explicit !== undefined) return explicit
  const header = headerPairs(view).find(([key]) => key.toLowerCase() === "content-type")
  if (header === undefined) return undefined
  const value = header[1].toLowerCase()
  if (value.includes("application/json")) return "application/json"
  if (value.includes("application/x-www-form-urlencoded")) {
    return "application/x-www-form-urlencoded"
  }
  if (value.includes("multipart/form-data")) return "multipart/form-data"
  return undefined
}

const escapeBashString = (value: string): string => value.replace(/(["$`\\])/gu, "\\$1")

const sortJsonValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortJsonValue)
  if (!Predicate.isObject(value)) return value
  const sorted: Record<string, unknown> = {}
  for (const key of Object.keys(value).toSorted((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base", numeric: true }),
  )) {
    sorted[key] = sortJsonValue(value[key])
  }
  return sorted
}

export const buildCurl = (
  view: RequestView,
  info: UrlInfo,
  contentType: string | undefined,
): string => {
  const method = Option.getOrUndefined(view.method)
  let result = "curl"
  if (method !== undefined && method !== "GET") result += ` \\\n -X ${method}`
  const headers = headerPairs(view).toSorted(([left], [right]) =>
    left === right ? 0 : left < right ? -1 : 1,
  )
  const compressed = headers.some(
    ([key, value]) => key === "Accept-Encoding" && value.includes("gzip"),
  )
  if (compressed) result += " \\\n --compressed"
  for (const [key, value] of headers) {
    result += ` \\\n -H "${escapeBashString(`${key}: ${value}`)}"`
  }
  const data = Option.getOrUndefined(view.data)
  if (data !== undefined) {
    if (contentType === "application/json") {
      result += ` \\\n --data "${escapeBashString(JSON.stringify(sortJsonValue(data)))}"`
    } else if (
      contentType === "application/x-www-form-urlencoded" ||
      contentType === "multipart/form-data"
    ) {
      result += ` \\\n --data "${escapeBashString(encodeSearchParams(data))}"`
    } else if (typeof data === "string") {
      result += ` \\\n --data "${escapeBashString(data)}"`
    }
  }
  result += ` \\\n "${escapeBashString(info.fullUrl)}"`
  return result
}

export const truncatePath = (path: string): string =>
  path.length > 36 ? `…${path.slice(-35)}` : path
