import type { StoredEvent } from "@watchpost/contract"
import { Option, Predicate } from "effect"

export type Raw = StoredEvent["raw"]

export type BreadcrumbView = {
  readonly id: string
  readonly time: string
  readonly category: string
  readonly message: string
  readonly level: Option.Option<string>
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

const textOr = (value: unknown, fallback: string): string =>
  Option.getOrElse(asText(value), () => fallback)

const clock = (seconds: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(seconds * 1000))

export function breadcrumbsFrom(raw: Raw, locale: string): readonly BreadcrumbView[] {
  return asArray(raw.breadcrumbs).flatMap((item, index) => {
    const record = asRecord(item)
    if (Option.isNone(record)) return []
    const timestamp = record.value.timestamp
    return [
      {
        id: `${index}-${textOr(record.value.category, "default")}`,
        time: typeof timestamp === "number" ? clock(timestamp, locale) : "",
        category: textOr(record.value.category, "default"),
        message: textOr(record.value.message, ""),
        level: Option.filter(asText(record.value.level), (level) => level !== "info"),
      },
    ]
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

export function eventViewFrom(raw: Raw, locale: string) {
  return {
    breadcrumbs: breadcrumbsFrom(raw, locale),
    tags: tagsFrom(raw),
    contexts: contextsFrom(raw),
    extra: extraFrom(raw),
    trace: traceFrom(raw),
    diagnostics: diagnosticsFrom(raw),
    handled: handledFrom(raw),
  }
}
