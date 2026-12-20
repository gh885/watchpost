import type { StoredEvent } from "@watchpost/contract"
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

export type DiagnosticView = {
  readonly code: string
  readonly filename: Option.Option<string>
  readonly debugId: Option.Option<string>
}

const asRecord = (value: unknown): Option.Option<Record<string, unknown>> =>
  Predicate.isObject(value) && !Array.isArray(value) ? Option.some(value) : Option.none()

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

function extraFrom(raw: Raw): readonly EntryView[] {
  return Option.match(asRecord(raw.extra), {
    onNone: () => [],
    onSome: (extra) =>
      Object.entries(extra).flatMap(([key, value]) =>
        Option.match(asText(value), {
          onNone: () => [],
          onSome: (text) => [{ key, value: text }],
        }),
      ),
  })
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

export function eventViewFrom(raw: Raw) {
  return {
    breadcrumbs: breadcrumbsFrom(raw),
    tags: tagsFrom(raw),
    contexts: contextsFrom(raw),
    extra: extraFrom(raw),
    trace: traceFrom(raw),
    diagnostics: diagnosticsFrom(raw),
    handled: handledFrom(raw),
  }
}
