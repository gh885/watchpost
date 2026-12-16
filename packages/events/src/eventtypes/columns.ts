import type { RawEvent } from "@watchpost/events/interfaces"
import { Option, Predicate, Record } from "effect"

export type EventColumns = {
  readonly transaction: Option.Option<string>
  readonly user: Option.Option<string>
  readonly os: Option.Option<string>
  readonly browser: Option.Option<string>
  readonly device: Option.Option<string>
  readonly url: Option.Option<string>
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
})
