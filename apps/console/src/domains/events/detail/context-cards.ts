import type { StoredEvent } from "@watchpost/contract"
import { EMAIL_PATTERN } from "@watchpost/identity"
import { Option } from "effect"

import { asRecord, asText, definedValue } from "./raw-fields.ts"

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
