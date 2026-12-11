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

const firstPresent = (values: readonly Option.Option<string>[]): Option.Option<string> =>
  values.find(Option.isSome) ?? Option.none()

const versioned = (value: unknown): Option.Option<string> =>
  Option.match(Option.all([text(pick(value, "name")), text(pick(value, "version"))]), {
    onNone: () => Option.none(),
    onSome: ([name, version]) => Option.some(`${name} ${version}`),
  })

export const eventColumns = (raw: RawEvent): EventColumns => ({
  transaction: firstPresent([text(pick(raw, "transaction")), text(pick(raw, "request", "url"))]),
  user: firstPresent([
    text(pick(raw, "user", "username")),
    text(pick(raw, "user", "email")),
    text(pick(raw, "user", "id")),
    text(pick(raw, "user", "ip_address")),
  ]),
  os: versioned(pick(raw, "contexts", "os")),
  browser: versioned(pick(raw, "contexts", "browser")),
  device: firstPresent([
    text(pick(raw, "contexts", "device", "family")),
    text(pick(raw, "contexts", "device", "model")),
    text(pick(raw, "contexts", "device", "brand")),
  ]),
  url: text(pick(raw, "request", "url")),
})
