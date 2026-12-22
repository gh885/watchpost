import type { StoredEvent } from "@watchpost/contract"
import { Option } from "effect"

import { breadcrumbsFrom } from "./breadcrumbs/parse.ts"
import { asArray, asRecord, asText, definedValue, type Raw } from "./raw-fields.ts"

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

export type ExtraEntryView = {
  readonly key: string
  readonly value: unknown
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
