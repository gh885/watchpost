import type { StoredEvent } from "@watchpost/contract"
import { Option, Predicate } from "effect"

export type Raw = StoredEvent["raw"]

export const asRecord = (value: unknown): Option.Option<Record<string, unknown>> =>
  Predicate.isObject(value) ? Option.some(value) : Option.none()

export const asArray = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])

export const toDisplayText = (value: unknown): string | undefined => {
  if (typeof value === "string") return value === "" ? undefined : value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (value === null || value === undefined) return undefined
  const encoded = JSON.stringify(value)
  return encoded === "" ? undefined : encoded
}

export const asText = (value: unknown): Option.Option<string> =>
  Option.fromUndefinedOr(toDisplayText(value))

export const definedValue = (value: unknown): Option.Option<unknown> =>
  value === undefined || value === null ? Option.none() : Option.some(value)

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
