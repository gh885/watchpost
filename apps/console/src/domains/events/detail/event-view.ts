import type { StoredEvent } from "@watchpost/contract"
import { EMAIL_PATTERN } from "@watchpost/identity"
import { Option, Predicate } from "effect"

export type Raw = StoredEvent["raw"]

export type BreadcrumbView = {
  readonly id: string
  readonly type: string
  readonly category: Option.Option<string>
  readonly timestamp: Option.Option<number>
  readonly message: Option.Option<string>
  readonly level: Option.Option<string>
  readonly data: Option.Option<Readonly<Record<string, unknown>>>
  readonly virtual: boolean
}

export type EntryView = {
  readonly key: string
  readonly value: string
}

export type ContextView = {
  readonly name: string
  readonly entries: readonly EntryView[]
}

export type MessageView = {
  readonly formatted: Option.Option<string>
  readonly params: Option.Option<readonly unknown[]>
}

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

export type ExtraEntryView = {
  readonly key: string
  readonly value: unknown
}

export type ContextEntryView = {
  readonly key: string
  readonly value: unknown
  readonly kind: "email" | "trace" | "plain"
}

export type ContextCardView = {
  readonly alias: string
  readonly type: string
  readonly titleOverride: Option.Option<string>
  readonly entries: readonly ContextEntryView[]
}

export type SdkView = {
  readonly name: Option.Option<string>
  readonly version: Option.Option<string>
}

export type DiagnosticView = {
  readonly code: string
  readonly filename: Option.Option<string>
  readonly debugId: Option.Option<string>
}

const asRecord = (value: unknown): Option.Option<Record<string, unknown>> =>
  Predicate.isObject(value) ? Option.some(value) : Option.none()

export function formatUnknownValue(
  value: unknown,
  options: {
    readonly nullText?: string
    readonly undefinedText?: string
    readonly stringifyObjects?: boolean
  } = {},
): string {
  const { nullText = "null", undefinedText = "", stringifyObjects = true } = options
  if (typeof value === "string") return value
  if (value === null) return nullText
  if (value === undefined) return undefinedText
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return value.toString()
  }
  if (!stringifyObjects || !Predicate.isObjectOrArray(value)) return ""
  try {
    return JSON.stringify(value)
  } catch {
    return ""
  }
}

const asArray = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

const asText = (value: unknown): Option.Option<string> => {
  if (typeof value === "string") return value === "" ? Option.none() : Option.some(value)
  if (typeof value === "number" || typeof value === "boolean") return Option.some(String(value))
  if (value === null || value === undefined) return Option.none()
  return Option.some(JSON.stringify(value))
}

const BREADCRUMB_TYPES = new Set([
  "default",
  "debug",
  "error",
  "navigation",
  "http",
  "info",
  "query",
  "ui",
  "user",
  "warning",
  "system",
  "session",
  "transaction",
  "device",
  "network",
  "connectivity",
])

const normalizeBreadcrumbType = (rawType: string, category: Option.Option<string>): string => {
  if (rawType === "exception") return "error"
  if (rawType !== "default") {
    return BREADCRUMB_TYPES.has(rawType) ? rawType : "default"
  }
  return Option.match(category, {
    onNone: () => "default",
    onSome: (value) => {
      const [head, tail] = value.split(".")
      if (head !== undefined && BREADCRUMB_TYPES.has(head)) return head
      if (head === "console" || head === "Logcat" || head === "Timber") return "debug"
      if (head === "session") return "navigation"
      if (
        head === "graphql" ||
        head === "mutation" ||
        head === "subscription" ||
        head === "data_loader"
      ) {
        return "query"
      }
      if (head === "sentry" && (tail === "transaction" || tail === "event")) {
        return "transaction"
      }
      return "default"
    },
  })
}

const breadcrumbData = (value: unknown): Option.Option<Readonly<Record<string, unknown>>> =>
  Option.map(asRecord(value), (record) => record)

const breadcrumbTimestamp = (value: unknown): Option.Option<number> =>
  typeof value === "number" && Number.isFinite(value) ? Option.some(value) : Option.none()

export function breadcrumbsFrom(raw: Raw): readonly BreadcrumbView[] {
  return asArray(raw.breadcrumbs).flatMap((item, index) => {
    const record = asRecord(item)
    if (Option.isNone(record)) return []
    const category = asText(record.value.category)
    const rawType = Option.getOrElse(asText(record.value.type), () => "default")
    const type = normalizeBreadcrumbType(rawType, category)
    return [
      {
        id: `${index}-${Option.getOrElse(category, () => "default")}`,
        type,
        category,
        timestamp: breadcrumbTimestamp(record.value.timestamp),
        message: asText(record.value.message),
        level: asText(record.value.level),
        data: breadcrumbData(record.value.data),
        virtual: false,
      },
    ]
  })
}

export function virtualBreadcrumbFrom(event: StoredEvent): Option.Option<BreadcrumbView> {
  const exception = event.event.exception?.values[0]
  if (exception !== undefined) {
    const data: Record<string, unknown> = {}
    if (exception.type !== undefined) data.type = exception.type
    if (exception.value !== undefined) data.value = exception.value
    return Option.some({
      id: "virtual",
      type: "error",
      category: Option.some("exception"),
      timestamp: Option.some(event.event.timestamp),
      message: Option.none(),
      level: Option.some("error"),
      data: Object.keys(data).length === 0 ? Option.none() : Option.some(data),
      virtual: true,
    })
  }
  const message = event.event.message?.formatted ?? event.event.message?.template
  if (message === undefined || message === "") return Option.none()
  return Option.some({
    id: "virtual",
    type: "info",
    category: Option.some("message"),
    timestamp: Option.some(event.event.timestamp),
    message: Option.some(message),
    level: Option.fromUndefinedOr(event.event.level),
    data: Option.none(),
    virtual: true,
  })
}

export function tagsFrom(raw: Raw): readonly EntryView[] {
  const entries = Array.isArray(raw.tags)
    ? asArray(raw.tags).flatMap((item) => {
        const pair = asArray(item)
        const key = asText(pair[0])
        const value = asText(pair[1])
        return Option.isSome(key) && Option.isSome(value)
          ? [{ key: key.value, value: value.value }]
          : []
      })
    : Option.match(asRecord(raw.tags), {
        onNone: () => [],
        onSome: (record) =>
          Object.entries(record).flatMap(([key, value]) =>
            Option.match(asText(value), {
              onNone: () => [],
              onSome: (text) => [{ key, value: text }],
            }),
          ),
      })
  return entries.toSorted((left, right) => left.key.localeCompare(right.key))
}

export function contextsFrom(raw: Raw): readonly ContextView[] {
  return Option.match(asRecord(raw.contexts), {
    onNone: () => [],
    onSome: (contexts) =>
      Object.entries(contexts).flatMap(([name, value]) =>
        Option.match(asRecord(value), {
          onNone: () => [],
          onSome: (record) => {
            const entries = Object.entries(record).flatMap(([key, entry]) =>
              Option.match(asText(entry), {
                onNone: () => [],
                onSome: (text) => [{ key, value: text }],
              }),
            )
            return entries.length === 0 ? [] : [{ name, entries }]
          },
        }),
      ),
  })
}

export function extraEntriesFrom(raw: Raw): readonly ExtraEntryView[] {
  return Option.match(asRecord(raw.extra), {
    onNone: () => [],
    onSome: (extra) => Object.entries(extra).map(([key, value]) => ({ key, value })),
  })
}

const definedValue = (value: unknown): Option.Option<unknown> =>
  value === undefined || value === null ? Option.none() : Option.some(value)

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

export function messageFrom(event: StoredEvent): Option.Option<MessageView> {
  const message = event.event.message
  if (message === undefined) return Option.none()
  const formatted = Option.orElse(Option.fromUndefinedOr(message.formatted), () =>
    Option.fromUndefinedOr(message.template),
  )
  const params = Option.filter(
    Option.fromUndefinedOr(message.params),
    (entries) => entries.length > 0,
  )
  if (Option.isNone(formatted) && Option.isNone(params)) return Option.none()
  return Option.some({ formatted, params })
}

export function sdkFrom(raw: Raw): Option.Option<SdkView> {
  return Option.flatMap(asRecord(raw.sdk), (sdk) => {
    const name = Option.flatMap(definedValue(sdk.name), asText)
    const version = Option.flatMap(definedValue(sdk.version), asText)
    return Option.isNone(name) && Option.isNone(version)
      ? Option.none()
      : Option.some({ name, version })
  })
}

const contextType = (alias: string, record: Readonly<Record<string, unknown>>): string =>
  Option.match(Option.flatMap(definedValue(record.type), asText), {
    onNone: () => alias,
    onSome: (type) => (type === "default" ? alias : type),
  })

const contextEntryKind = (type: string, key: string, value: unknown): ContextEntryView["kind"] => {
  if (type === "user" && key === "email" && typeof value === "string") {
    return EMAIL_PATTERN.test(value) ? "email" : "plain"
  }
  if (type === "trace" && key === "trace_id" && typeof value === "string") return "trace"
  return "plain"
}

const contextCardFrom = (alias: string, value: unknown): Option.Option<ContextCardView> =>
  Option.flatMap(asRecord(value), (record) => {
    const type = contextType(alias, record)
    const entries = Object.entries(record)
      .filter(([key, entry]) => key !== "type" && entry !== undefined && entry !== null)
      .map<ContextEntryView>(([key, entry]) => ({
        key,
        value: entry,
        kind: contextEntryKind(type, key, entry),
      }))
    if (entries.length === 0) return Option.none()
    const title = Option.filter(
      definedValue(record.title),
      (entry): entry is string => typeof entry === "string",
    )
    return Option.some({ alias, type, titleOverride: title, entries })
  })

export function contextCardsFrom(event: StoredEvent): readonly ContextCardView[] {
  const raw = event.raw
  const emptyRecord: Readonly<Record<string, unknown>> = {}
  const contexts: Readonly<Record<string, unknown>> = Option.getOrElse(
    asRecord(raw.contexts),
    () => emptyRecord,
  )
  const rawUser: Readonly<Record<string, unknown>> = Option.getOrElse(
    asRecord(raw.user),
    () => emptyRecord,
  )
  const contextUser: Readonly<Record<string, unknown>> = Option.getOrElse(
    asRecord(contexts.user),
    () => emptyRecord,
  )
  const user: Readonly<Record<string, unknown>> = { ...contextUser, ...rawUser }
  const cards: ContextCardView[] = []
  const ordered = ["response", "feedback", "user", "browser", "runtime", "os"] as const
  const seen = new Set<string>()
  for (const alias of ordered) {
    seen.add(alias)
    const value = alias === "user" ? user : contexts[alias]
    const card = contextCardFrom(alias, value)
    if (Option.isSome(card)) cards.push(card.value)
  }
  const others = Object.entries(contexts).toSorted(([left], [right]) => left.localeCompare(right))
  for (const [alias, value] of others) {
    if (seen.has(alias) || alias === "trace") continue
    const card = contextCardFrom(alias, value)
    if (Option.isSome(card)) cards.push(card.value)
  }
  const trace = contextCardFrom("trace", contexts.trace)
  if (Option.isSome(trace)) cards.push(trace.value)
  return cards
}

function handledFrom(raw: Raw): Option.Option<boolean> {
  return Option.gen(function* () {
    const exception = yield* asRecord(raw.exception)
    const record = yield* asRecord(asArray(exception.values).at(-1))
    const mechanism = yield* asRecord(record.mechanism)
    if (typeof mechanism.handled !== "boolean") return yield* Option.none()
    return mechanism.handled
  })
}

function traceFrom(raw: Raw): {
  readonly traceId: Option.Option<string>
  readonly spanId: Option.Option<string>
} {
  const trace = Option.flatMap(asRecord(raw.contexts), (contexts) => asRecord(contexts.trace))
  return {
    traceId: Option.flatMap(trace, (value) => asText(value.trace_id)),
    spanId: Option.flatMap(trace, (value) => asText(value.span_id)),
  }
}

export function diagnosticsFrom(raw: Raw): readonly DiagnosticView[] {
  return asArray(raw.errors).flatMap((item) =>
    Option.match(
      Option.gen(function* () {
        const record = yield* asRecord(item)
        const code = yield* asText(record.type)
        return { record, code }
      }),
      {
        onNone: () => [],
        onSome: ({ record, code }) => {
          const data: Record<string, unknown> = Option.getOrElse(asRecord(record.data), () => ({}))
          return [
            {
              code,
              filename: asText(data.filename),
              debugId: asText(data.debug_id),
            },
          ]
        },
      },
    ),
  )
}

export const isValidTraceId = (traceId: string) => /^[0-9a-f]{32}$/u.test(traceId)

export function isValidHttpUrl(value: string): boolean {
  const parsed = URL.parse(value)
  return parsed !== null && (parsed.protocol === "http:" || parsed.protocol === "https:")
}

export function occurrenceKeys<T>(
  items: readonly T[],
  key: (item: T) => string,
): readonly string[] {
  const seen = new Map<string, number>()
  return items.map((item) => {
    const base = key(item)
    const count = seen.get(base) ?? 0
    seen.set(base, count + 1)
    return `${base}#${count}`
  })
}

export function eventViewFrom(raw: Raw) {
  return {
    breadcrumbs: breadcrumbsFrom(raw),
    tags: tagsFrom(raw),
    contexts: contextsFrom(raw),
    trace: traceFrom(raw),
    diagnostics: diagnosticsFrom(raw),
    handled: handledFrom(raw),
  }
}
