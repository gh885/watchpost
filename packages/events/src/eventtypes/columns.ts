import { Option, Predicate, Record } from "effect"

import type { RawEvent } from "../model.ts"

export type EventColumns = {
  readonly transaction: Option.Option<string>
  readonly user: Option.Option<string>
  readonly os: Option.Option<string>
  readonly browser: Option.Option<string>
  readonly device: Option.Option<string>
  readonly url: Option.Option<string>
  readonly tags: Readonly<Record<string, string>>
}

const MAX_COLUMN_LENGTH = 200

const pick = (value: unknown, ...path: readonly string[]): unknown =>
  path.reduce<unknown>(
    (current, key) =>
      Predicate.isObject(current) && Record.has(current, key) ? current[key] : undefined,
    value,
  )

const text = (value: unknown): Option.Option<string> => {
  if (typeof value !== "string") return Option.none()
  const trimmed = value.trim()
  if (trimmed === "") return Option.none()
  return Option.some(
    trimmed.length > MAX_COLUMN_LENGTH ? `${trimmed.slice(0, MAX_COLUMN_LENGTH)}…` : trimmed,
  )
}

const firstText = (raw: RawEvent, paths: readonly (readonly string[])[]): Option.Option<string> => {
  for (const path of paths) {
    const found = text(pick(raw, ...path))
    if (Option.isSome(found)) return found
  }
  return Option.none()
}

const versioned = (value: unknown): Option.Option<string> =>
  Option.map(
    Option.all([text(pick(value, "name")), text(pick(value, "version"))]),
    ([name, version]) => `${name} ${version}`,
  )

const tagText = (value: unknown): string | undefined => {
  if (typeof value === "string") {
    const trimmed = value.trim()
    return trimmed === "" ? undefined : trimmed.slice(0, MAX_COLUMN_LENGTH)
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return undefined
}

export function* eventTagEntries(source: unknown): Iterable<readonly [string, unknown]> {
  if (!Array.isArray(source)) {
    if (Predicate.isObject(source)) yield* Object.entries(source)
    return
  }
  for (const item of source) {
    if (Array.isArray(item)) {
      if (item.length === 2 && typeof item[0] === "string") yield [item[0], item[1]]
    } else if (Predicate.isObject(item) && typeof item.key === "string") {
      yield [item.key, item.value]
    }
  }
}

const eventTags = (raw: RawEvent): Readonly<Record<string, string>> => {
  const tags: Record<string, string> = {}
  for (const [key, value] of eventTagEntries(raw.tags)) {
    const normalized = key.trim().toLowerCase().slice(0, MAX_COLUMN_LENGTH)
    const normalizedValue = tagText(value)
    if (normalized !== "" && normalizedValue !== undefined) tags[normalized] = normalizedValue
  }
  return tags
}

export const eventColumns = (raw: RawEvent): EventColumns => ({
  transaction: firstText(raw, [["transaction"], ["request", "url"]]),
  user: firstText(raw, [
    ["user", "username"],
    ["user", "email"],
    ["user", "id"],
    ["user", "ip_address"],
  ]),
  os: versioned(pick(raw, "contexts", "os")),
  browser: versioned(pick(raw, "contexts", "browser")),
  device: firstText(raw, [
    ["contexts", "device", "family"],
    ["contexts", "device", "model"],
    ["contexts", "device", "brand"],
  ]),
  url: text(pick(raw, "request", "url")),
  tags: eventTags(raw),
})
